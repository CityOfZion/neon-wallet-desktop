import { useMemo } from 'react'

import type { TBSStellarName } from '@cityofzion/bs-stellar'
import { Keypair } from '@stellar/stellar-sdk'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { LoggerHelper } from '@renderer/helpers/LoggerHelper'
import { ReduxHelper } from '@renderer/helpers/ReduxHelper'
import { StellarSmartWalletHelper } from '@renderer/helpers/StellarSmartWalletHelper'
import { ToastHelper } from '@renderer/helpers/ToastHelper'

import { authReducerActions } from '@renderer/store/reducers/auth'
import { AppError } from '@shared/helpers/SharedErrorHelper'
import type { TUseStellarSmartWalletTransferMutationParams } from '@shared/types/hooks'
import type { TAccount, TStellarSmartWallet } from '@shared/types/store'

import { useStellarSmartWalletsSelector } from './useAuthSelector'
import { useAppDispatch } from './useRedux'
import {
  buildStellarScheduledPaymentsQueryKey,
  useStellarNetwork,
  useStellarTransactionSubmitter,
} from './useStellarScheduledPayments'

const buildSmartWalletQueryKey = (networkId: string, address?: string) => {
  const key: any[] = ['stellar-smart-wallet', networkId]

  if (address) key.push(address)

  return key
}

// Network and contract errors are shown with their cause, since they're the only hint of what failed on chain
const buildErrorMessage = (error: unknown, fallbackMessage: string) => {
  if (error instanceof AppError) return error.displayMessage

  const cause = error instanceof Error ? error.message : String(error)

  return cause ? `${fallbackMessage} (${cause.slice(0, 200)})` : fallbackMessage
}

/**
 * Smart Wallet of a Stellar account on the current network. The address is derived from the owner, so it's known
 * before deploying, and automatic payments are ready once the executor can call the scheduled payments contract.
 */
export const useStellarSmartWallet = (stellarAccount?: TAccount<TBSStellarName>) => {
  const { stellarNetwork } = useStellarNetwork()
  const { stellarSmartWallets } = useStellarSmartWalletsSelector()

  const isNetworkSupported = StellarSmartWalletHelper.isNetworkSupported(stellarNetwork.id)
  const canOwn = !!stellarAccount && stellarAccount.type !== 'watch'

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
    queryKey: [...buildSmartWalletQueryKey(stellarNetwork.id, address), 'owner-exists'],
    queryFn: () =>
      StellarSmartWalletHelper.accountExists({ networkId: stellarNetwork.id, address: stellarAccount!.address }),
    enabled: !!address && canOwn,
  })

  return {
    address,
    smartWallet,
    isNetworkSupported,
    canOwn,
    ownerExists: ownerExistsQuery.data,
    isAutomationReady: canOwn && smartWallet?.scheduledPaymentsRuleId !== undefined,
  }
}

// Raw balances of the given SAC tokens held by the Smart Wallet, by token contract id
export const useStellarSmartWalletBalancesQuery = (address: string | undefined, tokenContractIds: string[]) => {
  const { stellarNetwork } = useStellarNetwork()

  return useQuery({
    queryKey: [...buildSmartWalletQueryKey(stellarNetwork.id, address), 'balances', tokenContractIds],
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
 * Enables automatic payments, resuming from the last completed step: deploys the Smart Wallet, creates and funds the
 * executor account and allows it to call the scheduled payments contract. The executor key is saved, encrypted with
 * the login password, before its account is funded, so the funds are never sent to a lost key.
 */
export const useStellarSmartWalletSetupMutation = () => {
  const { t } = useTranslation('hooks', { keyPrefix: 'useStellarSmartWalletSetupMutation' })
  const dispatch = useAppDispatch()
  const queryClient = useQueryClient()
  const { stellarNetwork } = useStellarNetwork()
  const { stellarSmartWalletsRef } = useStellarSmartWalletsSelector()
  const submit = useStellarTransactionSubmitter()

  return useMutation({
    mutationKey: ['stellar-smart-wallet-setup'],
    mutationFn: async ({ stellarAccount }: { stellarAccount: TAccount<TBSStellarName> }) => {
      const networkId = stellarNetwork.id
      const params = { networkId, ownerAddress: stellarAccount.address }
      const address = StellarSmartWalletHelper.getAddress(params)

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
        const loginSession = ReduxHelper.store.getState().auth.memoryData.loginSession

        if (!loginSession) throw new AppError(t('errorMessage'))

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

      if (smartWallet.scheduledPaymentsRuleId === undefined) {
        const invocation = StellarSmartWalletHelper.buildAddScheduledPaymentsRuleInvocation({
          ...params,
          executorAddress,
          currentLedger: await StellarSmartWalletHelper.getLatestLedger(networkId),
        })
        const transaction = await StellarSmartWalletHelper.buildOwnerInvocationTransaction({ ...params, ...invocation })
        const { returnValue } = await submit({ stellarAccount, ...transaction })

        dispatch(
          authReducerActions.saveStellarSmartWallet({
            ...smartWallet,
            scheduledPaymentsRuleId: StellarSmartWalletHelper.parseContextRuleId(returnValue),
          })
        )
      }

      return { address }
    },
    onSuccess: () => {
      ToastHelper.success({ message: t('successMessage') })
    },
    onError: error => {
      LoggerHelper.sentry(error, { where: 'useStellarSmartWalletSetupMutation' })
      ToastHelper.error({ message: buildErrorMessage(error, t('errorMessage')), duration: 12000 })
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: buildSmartWalletQueryKey(stellarNetwork.id) })
    },
  })
}

// Moves tokens between the account and its Smart Wallet. Withdrawals are authorized by the owner rule.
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
      ToastHelper.error({ message: buildErrorMessage(error, t('errorMessage')), duration: 12000 })
    },
    onSettled: (_data, _error, { stellarAccount }) => {
      const smartWalletAddress = StellarSmartWalletHelper.getAddress({
        networkId: stellarNetwork.id,
        ownerAddress: stellarAccount.address,
      })

      queryClient.invalidateQueries({ queryKey: buildSmartWalletQueryKey(stellarNetwork.id, smartWalletAddress) })
      queryClient.invalidateQueries({
        queryKey: buildStellarScheduledPaymentsQueryKey(stellarNetwork, smartWalletAddress),
      })
    },
  })
}
