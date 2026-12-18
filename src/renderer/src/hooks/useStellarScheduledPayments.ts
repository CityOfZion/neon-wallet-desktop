import { useCallback, useMemo } from 'react'

import type { TBSToken, TTransactionDefault } from '@cityofzion/blockchain-service'
import { BSStellarConstants, type TBSStellarName } from '@cityofzion/bs-stellar'
import { Keypair, Transaction } from '@stellar/stellar-sdk'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { match } from 'ts-pattern'

import { AccountHelper } from '@renderer/helpers/AccountHelper'
import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { LoggerHelper } from '@renderer/helpers/LoggerHelper'
import { StellarScheduledPaymentsHelper } from '@renderer/helpers/StellarScheduledPaymentsHelper'
import { StellarSmartWalletHelper } from '@renderer/helpers/StellarSmartWalletHelper'
import { ToastHelper } from '@renderer/helpers/ToastHelper'

import { authReducerActions } from '@renderer/store/reducers/auth'
import { thunks } from '@renderer/store/thunks'
import type { TStellarScheduledPaymentsHelperAction } from '@shared/types/helpers'
import type { TUseStellarScheduledPaymentsMutationParams } from '@shared/types/hooks'
import type { TAccount, TStellarSmartWallet } from '@shared/types/store'

import { useStellarSmartWalletsSelector } from './useAuthSelector'
import { useBalance } from './useBalances'
import { useAppDispatch } from './useRedux'
import { useSelectedNetworkByBlockchainSelector } from './useSettingsSelector'

export const buildStellarQueryKey = (
  prefix: 'stellar-scheduled-payments' | 'stellar-smart-wallet',
  networkId: string,
  address?: string
): string[] => (address ? [prefix, networkId, address] : [prefix, networkId])

export const useStellarNetwork = () => {
  const {
    networkByBlockchain: { stellar: stellarNetwork },
  } = useSelectedNetworkByBlockchainSelector()

  return {
    stellarNetwork,
    isNetworkSupported: StellarScheduledPaymentsHelper.isNetworkSupported(stellarNetwork.id),
  }
}

// Contracts only know the SAC address, so tokens are mapped by it to show their symbols
export const useStellarScheduledPaymentsTokens = (stellarAccount?: TAccount<TBSStellarName>) => {
  const { stellarNetwork, isNetworkSupported } = useStellarNetwork()
  const balanceQuery = useBalance(stellarAccount)

  const tokenByContractId = useMemo(() => {
    const map = new Map<string, TBSToken>()

    if (!isNetworkSupported) return map

    const tokens = [
      BSStellarConstants.NATIVE_TOKEN,
      ...(balanceQuery.data?.tokensBalances ?? []).map(({ token }) => token),
    ]

    tokens.forEach(token => {
      try {
        const contractId = StellarScheduledPaymentsHelper.getTokenContractId(token, stellarNetwork.id)

        if (!map.has(contractId)) map.set(contractId, token)
      } catch {
        // Tokens that can't be converted to a SAC are not displayed by symbol
      }
    })

    return map
  }, [balanceQuery.data?.tokensBalances, isNetworkSupported, stellarNetwork.id])

  return { tokenByContractId, balanceQuery }
}

export const useStellarScheduledPaymentsAgreementsQuery = (payerAddress?: string) => {
  const { stellarNetwork, isNetworkSupported } = useStellarNetwork()

  return useQuery({
    queryKey: [...buildStellarQueryKey('stellar-scheduled-payments', stellarNetwork.id, payerAddress), 'agreements'],
    queryFn: () =>
      StellarScheduledPaymentsHelper.getAgreements({
        networkId: stellarNetwork.id,
        payerAddress: payerAddress!,
      }),
    enabled: !!payerAddress && isNetworkSupported,
  })
}

export const useStellarScheduledPaymentsHistoryQuery = (payerAddress?: string) => {
  const { stellarNetwork, isNetworkSupported } = useStellarNetwork()

  return useQuery({
    queryKey: [...buildStellarQueryKey('stellar-scheduled-payments', stellarNetwork.id, payerAddress), 'history'],
    queryFn: () =>
      StellarScheduledPaymentsHelper.getPaymentHistory({
        networkId: stellarNetwork.id,
        payerAddress: payerAddress!,
      }),
    enabled: !!payerAddress && isNetworkSupported,
  })
}

export const useStellarTransactionSubmitter = () => {
  const dispatch = useAppDispatch()
  const { stellarNetwork } = useStellarNetwork()

  return useCallback(
    async ({ stellarAccount, xdr, fee }: { stellarAccount: TAccount<TBSStellarName>; xdr: string; fee: string }) => {
      const service = BlockchainServiceHelper.bsAggregator.blockchainServicesByName.stellar
      const account = await AccountHelper.getServiceAccount(stellarAccount)

      // The service signs with the passphrase of its own network, which silently stays on the default one when the
      // stored network URL is rejected by it, so software keys sign here with the passphrase of the selected network
      const signedXdr = await match(account)
        .with({ isHardware: true }, async () => {
          if (service.network.id !== stellarNetwork.id) {
            throw new Error(`Stellar service is on ${service.network.id} instead of ${stellarNetwork.id}`)
          }

          const method = 'stellar_signXDR'
          const { signedXDR } = await service.walletConnectService.handlers[method].process({
            account,
            method,
            params: { xdr },
          })

          return signedXDR
        })
        .otherwise(async () => {
          const transaction = new Transaction(
            xdr,
            StellarScheduledPaymentsHelper.getNetworkPassphrase(stellarNetwork.id)
          )
          transaction.sign(Keypair.fromSecret(account.key))
          return transaction.toXDR()
        })

      // Submits through our own RPC server so a rejection keeps its reason
      const hash = await StellarScheduledPaymentsHelper.sendTransaction({ networkId: stellarNetwork.id, signedXdr })

      const pendingTransaction: TTransactionDefault<TBSStellarName> = {
        txId: hash,
        txIdUrl: service.explorerService.buildTransactionUrl(hash),
        blockchain: 'stellar',
        isPending: true,
        date: new Date().toJSON(),
        networkFeeAmount: fee,
        relatedAddress: stellarAccount.address,
        view: 'default',
        events: [],
      }

      dispatch(thunks.waitPendingTransaction({ pendingTransaction }))

      const returnValue = await StellarScheduledPaymentsHelper.waitForTransaction({
        networkId: stellarNetwork.id,
        hash,
      })

      return { hash, returnValue }
    },
    [dispatch, stellarNetwork.id]
  )
}

// Keeps the executor able to pay: token rules, rule validity and XLM for fees. Each step is signed only when needed.
export const useStellarSmartWalletMaintenance = () => {
  const dispatch = useAppDispatch()
  const submit = useStellarTransactionSubmitter()

  const ensureRulesValidity = useCallback(
    async ({
      stellarAccount,
      smartWallet,
      lastPaymentTimestamp,
    }: {
      stellarAccount: TAccount<TBSStellarName>
      smartWallet: TStellarSmartWallet
      lastPaymentTimestamp?: number
    }) => {
      const { networkId, address: smartWalletAddress } = smartWallet
      const params = { networkId, ownerAddress: stellarAccount.address }
      const ruleIds = [
        ...(smartWallet.scheduledPaymentsRuleId !== undefined ? [smartWallet.scheduledPaymentsRuleId] : []),
        ...smartWallet.tokenRules.map(({ ruleId }) => ruleId),
      ]
      const { minimumValidUntil, validUntil } = StellarSmartWalletHelper.getRuleValidity({
        currentLedger: await StellarSmartWalletHelper.getLatestLedger(networkId),
        lastPaymentTimestamp,
      })

      for (const ruleId of ruleIds) {
        const ruleValidUntil = await StellarSmartWalletHelper.getRuleValidUntil({
          networkId,
          smartWalletAddress,
          ruleId,
        })

        if (ruleValidUntil === undefined || ruleValidUntil >= minimumValidUntil) continue

        const transaction = await StellarSmartWalletHelper.buildOwnerInvocationTransaction({
          ...params,
          ...StellarSmartWalletHelper.buildUpdateRuleValidUntilInvocation({ ...params, ruleId, validUntil }),
        })

        await submit({ stellarAccount, ...transaction })
      }
    },
    [submit]
  )

  const topUpExecutorIfLow = useCallback(
    async ({
      stellarAccount,
      smartWallet,
      force = false,
    }: {
      stellarAccount: TAccount<TBSStellarName>
      smartWallet: TStellarSmartWallet
      force?: boolean
    }) => {
      const { networkId, executorAddress } = smartWallet
      const balance = await StellarSmartWalletHelper.getNativeBalance({ networkId, address: executorAddress })

      // An executor account that doesn't exist yet is created and funded by the setup
      if (balance === undefined || (!force && !StellarSmartWalletHelper.isExecutorBalanceLow(balance))) return

      await submit({
        stellarAccount,
        ...(await StellarSmartWalletHelper.buildTopUpExecutorTransaction({
          networkId,
          ownerAddress: stellarAccount.address,
          executorAddress,
        })),
      })
    },
    [submit]
  )

  // The spending limit is computed from the contract, so it covers one payment of every pending agreement of the token
  const prepareForNewAgreement = useCallback(
    async ({
      stellarAccount,
      smartWallet,
      tokenContractId,
      amount,
      paymentTimestamps,
    }: {
      stellarAccount: TAccount<TBSStellarName>
      smartWallet: TStellarSmartWallet
      tokenContractId: string
      amount: string
      paymentTimestamps: number[]
    }) => {
      const { networkId, executorAddress } = smartWallet
      const params = { networkId, ownerAddress: stellarAccount.address }
      const tokenRule = smartWallet.tokenRules.find(rule => rule.tokenContractId === tokenContractId)
      const pendingAgreements = (
        await StellarScheduledPaymentsHelper.getAgreements({ networkId, payerAddress: smartWallet.address })
      ).filter(agreement => StellarScheduledPaymentsHelper.hasPendingPayments(agreement))
      const pendingAmount = pendingAgreements
        .filter(agreement => agreement.tokenContractId === tokenContractId)
        .reduce((total, agreement) => total + BigInt(agreement.flatAmount), 0n)
      const spendingLimit = (pendingAmount + BigInt(amount)).toString()
      const lastPaymentTimestamp = Math.max(
        StellarScheduledPaymentsHelper.getLastPaymentTimestamp(pendingAgreements) ?? 0,
        ...paymentTimestamps
      )

      // Existing rules are renewed before a new one is created, so the new token rule isn't renewed again
      await ensureRulesValidity({ stellarAccount, smartWallet, lastPaymentTimestamp })

      const invocation = tokenRule
        ? await StellarSmartWalletHelper.buildSetSpendingLimitInvocation({
            ...params,
            ruleId: tokenRule.ruleId,
            spendingLimit,
          })
        : StellarSmartWalletHelper.buildAddTokenRuleInvocation({
            ...params,
            executorAddress,
            validUntil: StellarSmartWalletHelper.getRuleValidity({
              currentLedger: await StellarSmartWalletHelper.getLatestLedger(networkId),
              lastPaymentTimestamp,
            }).validUntil,
            tokenContractId,
            spendingLimit,
          })

      const transaction = await StellarSmartWalletHelper.buildOwnerInvocationTransaction({ ...params, ...invocation })
      const { returnValue } = await submit({ stellarAccount, ...transaction })

      const ruleId = tokenRule?.ruleId ?? StellarSmartWalletHelper.parseContextRuleId(returnValue)

      dispatch(
        authReducerActions.saveStellarSmartWallet({
          ...smartWallet,
          tokenRules: [
            ...smartWallet.tokenRules.filter(rule => rule.tokenContractId !== tokenContractId),
            { tokenContractId, ruleId, spendingLimit },
          ],
        })
      )

      await topUpExecutorIfLow({ stellarAccount, smartWallet })
    },
    [dispatch, ensureRulesValidity, submit, topUpExecutorIfLow]
  )

  return { ensureRulesValidity, topUpExecutorIfLow, prepareForNewAgreement }
}

// Feedback can be turned off when the caller displays its own success and error states
export const useStellarScheduledPaymentsMutation = ({ withFeedback = true }: { withFeedback?: boolean } = {}) => {
  const { t } = useTranslation('hooks', { keyPrefix: 'useStellarScheduledPaymentsMutation' })
  const queryClient = useQueryClient()
  const { stellarNetwork } = useStellarNetwork()
  const { stellarSmartWalletsRef } = useStellarSmartWalletsSelector()
  const submit = useStellarTransactionSubmitter()
  const { prepareForNewAgreement } = useStellarSmartWalletMaintenance()

  const buildSmartWalletTransaction = async (
    stellarAccount: TAccount<TBSStellarName>,
    action: TStellarScheduledPaymentsHelperAction
  ) => {
    const params = { networkId: stellarNetwork.id, ownerAddress: stellarAccount.address }
    const smartWalletAddress = StellarSmartWalletHelper.getAddress(params)
    const smartWallet = stellarSmartWalletsRef.current.find(
      ({ address, networkId }) => address === smartWalletAddress && networkId === stellarNetwork.id
    )

    if (action.type === 'create') {
      if (!smartWallet) throw new Error('Smart Wallet automatic payments are not enabled')

      await prepareForNewAgreement({
        stellarAccount,
        smartWallet,
        tokenContractId: action.tokenContractId,
        amount: action.amount,
        paymentTimestamps: action.paymentTimestamps,
      })
    }

    const { contract } = StellarScheduledPaymentsHelper.getDeploymentOrThrow(stellarNetwork.id)
    const { method, args } = StellarScheduledPaymentsHelper.buildInvocation(smartWalletAddress, action)

    return StellarSmartWalletHelper.buildOwnerInvocationTransaction({
      ...params,
      contractId: contract.contractId(),
      method,
      args,
    })
  }

  return useMutation({
    mutationKey: ['stellar-scheduled-payments'],
    mutationFn: async ({ stellarAccount, action, payer = 'account' }: TUseStellarScheduledPaymentsMutationParams) => {
      // Simulation runs before signing, so contract errors (e.g. payment not due) surface without a signature request
      const transaction =
        payer === 'smartWallet'
          ? await buildSmartWalletTransaction(stellarAccount, action)
          : await StellarScheduledPaymentsHelper.buildTransaction({
              networkId: stellarNetwork.id,
              payerAddress: stellarAccount.address,
              action,
            })

      const { hash } = await submit({ stellarAccount, ...transaction })

      return { action, hash }
    },
    onSuccess: ({ action }) => {
      if (!withFeedback) return

      ToastHelper.success({ message: t(`successMessages.${action.type}`) })
    },
    onError: (error, { action }) => {
      LoggerHelper.sentry(error, { where: 'useStellarScheduledPaymentsMutation', operation: action.type })

      if (!withFeedback) return

      const contractErrorKey = StellarScheduledPaymentsHelper.getContractErrorKey(error)

      ToastHelper.error({
        message: contractErrorKey ? t(`contractErrors.${contractErrorKey}`) : t('errorMessage'),
        duration: 8000,
      })
    },
    onSettled: (_data, _error, { stellarAccount, payer = 'account' }) => {
      const payerAddress =
        payer === 'smartWallet'
          ? StellarSmartWalletHelper.getAddress({ networkId: stellarNetwork.id, ownerAddress: stellarAccount.address })
          : stellarAccount.address

      queryClient.invalidateQueries({
        queryKey: buildStellarQueryKey('stellar-scheduled-payments', stellarNetwork.id, payerAddress),
      })
      queryClient.invalidateQueries({
        queryKey: buildStellarQueryKey('stellar-smart-wallet', stellarNetwork.id, payerAddress),
      })
    },
  })
}
