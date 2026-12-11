import { useMemo } from 'react'

import type { TBSStellarName } from '@cityofzion/bs-stellar'
import { Keypair } from '@stellar/stellar-sdk'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { LoggerHelper } from '@renderer/helpers/LoggerHelper'
import { ReduxHelper } from '@renderer/helpers/ReduxHelper'
import { StellarScheduledPaymentsHelper } from '@renderer/helpers/StellarScheduledPaymentsHelper'
import { StellarSmartWalletHelper } from '@renderer/helpers/StellarSmartWalletHelper'
import { ToastHelper } from '@renderer/helpers/ToastHelper'

import { authReducerActions } from '@renderer/store/reducers/auth'
import { AppError } from '@shared/helpers/SharedErrorHelper'
import type { TUseStellarSmartWalletTransferMutationParams } from '@shared/types/hooks'
import type { TAccount, TStellarSmartWallet } from '@shared/types/store'

import { useLoginSessionSelector, useStellarSmartWalletsSelector } from './useAuthSelector'
import { useAppDispatch } from './useRedux'
import {
  buildStellarQueryKey,
  useStellarNetwork,
  useStellarSmartWalletMaintenance,
  useStellarTransactionSubmitter,
} from './useStellarScheduledPayments'

export const useStellarSmartWallet = (stellarAccount?: TAccount<TBSStellarName>) => {
  const { stellarNetwork } = useStellarNetwork()
  const { stellarSmartWallets } = useStellarSmartWalletsSelector()
  const { loginSession } = useLoginSessionSelector()

  const isNetworkSupported = StellarSmartWalletHelper.isNetworkSupported(stellarNetwork.id)
  const canOwn = !!stellarAccount && stellarAccount.type !== 'watch'
  // Key and hardware logins clear their data when Neon closes, which would lose the executor key
  const isLoginTypeSupported = loginSession?.type === 'password'

  const address = useMemo(
    () =>
      stellarAccount && isNetworkSupported
        ? StellarSmartWalletHelper.getAddress({ networkId: stellarNetwork.id, ownerAddress: stellarAccount.address })
        : undefined,
    [isNetworkSupported, stellarAccount, stellarNetwork.id]
  )

  const smartWallet = stellarSmartWallets.find(
    wallet => wallet.address === address && wallet.networkId === stellarNetwork.id
  )

  // Unfunded Stellar accounts don't exist on chain, so they can't deploy or pay the Smart Wallet setup
  const ownerExistsQuery = useQuery({
    queryKey: [...buildStellarQueryKey('stellar-smart-wallet', stellarNetwork.id, address), 'owner-exists'],
    queryFn: () =>
      StellarSmartWalletHelper.accountExists({ networkId: stellarNetwork.id, address: stellarAccount!.address }),
    enabled: !!address && canOwn,
  })

  const scheduledPaymentsRuleId = smartWallet?.scheduledPaymentsRuleId

  // Executor rules expire, so automatic payments are only on while the scheduled payments rule is valid
  const isRuleExpiredQuery = useQuery({
    queryKey: [
      ...buildStellarQueryKey('stellar-smart-wallet', stellarNetwork.id, address),
      'rule-expired',
      scheduledPaymentsRuleId,
    ],
    queryFn: async () => {
      const [validUntil, currentLedger] = await Promise.all([
        StellarSmartWalletHelper.getRuleValidUntil({
          networkId: stellarNetwork.id,
          smartWalletAddress: address!,
          ruleId: scheduledPaymentsRuleId!,
        }),
        StellarSmartWalletHelper.getLatestLedger(stellarNetwork.id),
      ])

      return validUntil !== undefined && validUntil <= currentLedger
    },
    enabled: !!address && scheduledPaymentsRuleId !== undefined,
  })

  const executorBalanceQuery = useQuery({
    queryKey: [
      ...buildStellarQueryKey('stellar-smart-wallet', stellarNetwork.id, address),
      'executor-balance',
      smartWallet?.executorAddress,
    ],
    queryFn: async () =>
      (await StellarSmartWalletHelper.getNativeBalance({
        networkId: stellarNetwork.id,
        address: smartWallet!.executorAddress,
      })) ?? '0',
    enabled: !!address && !!smartWallet,
  })

  return {
    address,
    smartWallet,
    isNetworkSupported,
    isLoginTypeSupported,
    canOwn,
    ownerExists: ownerExistsQuery.data,
    isAutomationReady:
      canOwn && isLoginTypeSupported && scheduledPaymentsRuleId !== undefined && isRuleExpiredQuery.data !== true,
    executorBalance: executorBalanceQuery.data,
    isExecutorBalanceLow:
      executorBalanceQuery.data !== undefined &&
      StellarSmartWalletHelper.isExecutorBalanceLow(executorBalanceQuery.data),
  }
}

export const useStellarSmartWalletBalancesQuery = (address: string | undefined, tokenContractIds: string[]) => {
  const { stellarNetwork } = useStellarNetwork()

  return useQuery({
    queryKey: [
      ...buildStellarQueryKey('stellar-smart-wallet', stellarNetwork.id, address),
      'balances',
      tokenContractIds,
    ],
    queryFn: async () => {
      const isDeployed = await StellarSmartWalletHelper.isDeployed({ networkId: stellarNetwork.id, address: address! })

      const balances = await Promise.all(
        tokenContractIds.map(async tokenContractId => {
          const balance = isDeployed
            ? await StellarSmartWalletHelper.getTokenBalance({
                networkId: stellarNetwork.id,
                address: address!,
                tokenContractId,
              })
            : '0'

          return [tokenContractId, balance] as const
        })
      )

      return { isDeployed, balanceByTokenContractId: new Map<string, string>(balances) }
    },
    enabled: !!address && tokenContractIds.length > 0,
  })
}

/**
 * Resumes from the last completed step. The executor key is saved before funding, so funds never go to a lost key.
 * When enabled again, expired rules are renewed and rules of an executor whose key was lost are removed.
 */
export const useStellarSmartWalletSetupMutation = () => {
  const { t } = useTranslation('hooks', { keyPrefix: 'useStellarSmartWalletSetupMutation' })
  const dispatch = useAppDispatch()
  const queryClient = useQueryClient()
  const { stellarNetwork } = useStellarNetwork()
  const { stellarSmartWalletsRef } = useStellarSmartWalletsSelector()
  const submit = useStellarTransactionSubmitter()
  const { ensureRulesValidity, topUpExecutorIfLow } = useStellarSmartWalletMaintenance()

  return useMutation({
    mutationKey: ['stellar-smart-wallet-setup'],
    mutationFn: async ({ stellarAccount }: { stellarAccount: TAccount<TBSStellarName> }) => {
      const networkId = stellarNetwork.id
      const params = { networkId, ownerAddress: stellarAccount.address }
      const address = StellarSmartWalletHelper.getAddress(params)
      const loginSession = ReduxHelper.store.getState().auth.memoryData.loginSession

      // The executor key is only kept by password logins
      if (loginSession?.type !== 'password') throw new AppError(t('errorMessage'))

      if (!(await StellarSmartWalletHelper.accountExists({ networkId, address: stellarAccount.address }))) {
        throw new AppError(t('accountNotFoundMessage'))
      }

      if (!(await StellarSmartWalletHelper.isDeployed({ networkId, address }))) {
        await submit({ stellarAccount, ...(await StellarSmartWalletHelper.buildDeployTransaction(params)) })
      }

      let smartWallet = stellarSmartWalletsRef.current.find(
        wallet => wallet.address === address && wallet.networkId === networkId
      )

      if (!smartWallet) {
        // Rules of a previous executor can't be used without its key, so they're removed before creating a new one
        const orphanRuleIds = await StellarSmartWalletHelper.getExecutorRuleIds({
          networkId,
          smartWalletAddress: address,
        })

        for (const ruleId of orphanRuleIds) {
          const transaction = await StellarSmartWalletHelper.buildOwnerInvocationTransaction({
            ...params,
            ...StellarSmartWalletHelper.buildRemoveRuleInvocation({ ...params, ruleId }),
          })

          await submit({ stellarAccount, ...transaction })
        }

        const executorKeypair = Keypair.random()
        const encryptedExecutorKey = await window.api.sendAsync('encryption:encryptBasedEncryptedSecret', {
          value: executorKeypair.secret(),
          encryptedSecret: loginSession.encryptedPassword,
        })

        smartWallet = {
          address,
          ownerAddress: stellarAccount.address,
          networkId,
          executorAddress: executorKeypair.publicKey(),
          encryptedExecutorKey,
          tokenRules: [],
        } satisfies TStellarSmartWallet

        dispatch(authReducerActions.saveStellarSmartWallet(smartWallet))
      }

      const { executorAddress } = smartWallet

      if (!(await StellarSmartWalletHelper.accountExists({ networkId, address: executorAddress }))) {
        await submit({
          stellarAccount,
          ...(await StellarSmartWalletHelper.buildCreateExecutorAccountTransaction({ ...params, executorAddress })),
        })
      }

      const lastPaymentTimestamp = StellarScheduledPaymentsHelper.getLastPaymentTimestamp(
        await StellarScheduledPaymentsHelper.getAgreements({ networkId, payerAddress: address })
      )

      // Rules that already exist are renewed when they expire before the last scheduled payment
      await ensureRulesValidity({ stellarAccount, smartWallet, lastPaymentTimestamp })

      if (smartWallet.scheduledPaymentsRuleId === undefined) {
        const invocation = StellarSmartWalletHelper.buildAddScheduledPaymentsRuleInvocation({
          ...params,
          executorAddress,
          validUntil: StellarSmartWalletHelper.getRuleValidity({
            currentLedger: await StellarSmartWalletHelper.getLatestLedger(networkId),
            lastPaymentTimestamp,
          }).validUntil,
        })
        const transaction = await StellarSmartWalletHelper.buildOwnerInvocationTransaction({ ...params, ...invocation })
        const { returnValue } = await submit({ stellarAccount, ...transaction })

        smartWallet = {
          ...smartWallet,
          scheduledPaymentsRuleId: StellarSmartWalletHelper.parseContextRuleId(returnValue),
        }

        dispatch(authReducerActions.saveStellarSmartWallet(smartWallet))
      }

      await topUpExecutorIfLow({ stellarAccount, smartWallet })

      return { address }
    },
    onSuccess: () => {
      ToastHelper.success({ message: t('successMessage') })
    },
    onError: error => {
      LoggerHelper.sentry(error, { where: 'useStellarSmartWalletSetupMutation' })
      ToastHelper.error({ message: AppError.buildMessageWithCause(error, t('errorMessage')), duration: 12000 })
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: buildStellarQueryKey('stellar-smart-wallet', stellarNetwork.id) })
    },
  })
}

// Withdrawals are authorized by the owner rule
export const useStellarSmartWalletTransferMutation = () => {
  const { t } = useTranslation('hooks', { keyPrefix: 'useStellarSmartWalletTransferMutation' })
  const queryClient = useQueryClient()
  const { stellarNetwork } = useStellarNetwork()
  const submit = useStellarTransactionSubmitter()

  return useMutation({
    mutationKey: ['stellar-smart-wallet-transfer'],
    mutationFn: async ({
      stellarAccount,
      type,
      tokenContractId,
      amount,
    }: TUseStellarSmartWalletTransferMutationParams) => {
      const params = { networkId: stellarNetwork.id, ownerAddress: stellarAccount.address }
      const smartWalletAddress = StellarSmartWalletHelper.getAddress(params)
      const [from, to] =
        type === 'deposit' ? [stellarAccount.address, smartWalletAddress] : [smartWalletAddress, stellarAccount.address]

      const transaction = await StellarSmartWalletHelper.buildOwnerInvocationTransaction({
        ...params,
        ...StellarSmartWalletHelper.buildTransferInvocation({ tokenContractId, from, to, amount }),
      })

      return submit({ stellarAccount, ...transaction })
    },
    onSuccess: (_data, { type }) => {
      ToastHelper.success({ message: t(`successMessages.${type}`) })
    },
    onError: (error, { type }) => {
      LoggerHelper.sentry(error, { where: 'useStellarSmartWalletTransferMutation', operation: type })
      ToastHelper.error({ message: AppError.buildMessageWithCause(error, t('errorMessage')), duration: 12000 })
    },
    onSettled: (_data, _error, { stellarAccount }) => {
      const smartWalletAddress = StellarSmartWalletHelper.getAddress({
        networkId: stellarNetwork.id,
        ownerAddress: stellarAccount.address,
      })

      queryClient.invalidateQueries({
        queryKey: buildStellarQueryKey('stellar-smart-wallet', stellarNetwork.id, smartWalletAddress),
      })
      queryClient.invalidateQueries({
        queryKey: buildStellarQueryKey('stellar-scheduled-payments', stellarNetwork.id, smartWalletAddress),
      })
    },
  })
}

export const useStellarSmartWalletTopUpMutation = () => {
  const { t } = useTranslation('hooks', { keyPrefix: 'useStellarSmartWalletTopUpMutation' })
  const queryClient = useQueryClient()
  const { stellarNetwork } = useStellarNetwork()
  const { topUpExecutorIfLow } = useStellarSmartWalletMaintenance()

  return useMutation({
    mutationKey: ['stellar-smart-wallet-top-up'],
    mutationFn: ({
      stellarAccount,
      smartWallet,
    }: {
      stellarAccount: TAccount<TBSStellarName>
      smartWallet: TStellarSmartWallet
    }) => topUpExecutorIfLow({ stellarAccount, smartWallet, force: true }),
    onSuccess: () => {
      ToastHelper.success({ message: t('successMessage') })
    },
    onError: error => {
      LoggerHelper.sentry(error, { where: 'useStellarSmartWalletTopUpMutation' })
      ToastHelper.error({ message: AppError.buildMessageWithCause(error, t('errorMessage')), duration: 12000 })
    },
    onSettled: (_data, _error, { smartWallet }) => {
      queryClient.invalidateQueries({
        queryKey: buildStellarQueryKey('stellar-smart-wallet', stellarNetwork.id, smartWallet.address),
      })
    },
  })
}
