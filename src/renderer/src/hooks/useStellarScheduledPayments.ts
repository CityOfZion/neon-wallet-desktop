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
import type { TNetwork } from '@shared/types/blockchain'
import type { TStellarScheduledPaymentsHelperAction } from '@shared/types/helpers'
import type { TUseStellarScheduledPaymentsMutationParams } from '@shared/types/hooks'
import type { TAccount, TStellarSmartWallet } from '@shared/types/store'

import { useStellarSmartWalletsSelector } from './useAuthSelector'
import { useBalance } from './useBalances'
import { useAppDispatch } from './useRedux'
import { useSelectedNetworkByBlockchainSelector } from './useSettingsSelector'

export const buildStellarScheduledPaymentsQueryKey = (stellarNetwork: TNetwork, address?: string) => {
  const key: any[] = ['stellar-scheduled-payments', stellarNetwork.id]

  if (address) key.push(address)

  return key
}

export const useStellarNetwork = () => {
  const {
    networkByBlockchain: { stellar: stellarNetwork },
  } = useSelectedNetworkByBlockchainSelector()

  return {
    stellarNetwork,
    isNetworkSupported: StellarScheduledPaymentsHelper.isNetworkSupported(stellarNetwork.id),
  }
}

/**
 * Contracts only know the token SAC address, so the account tokens are mapped by it to show their symbols. Native XLM
 * comes first, as every account holds it.
 */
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

// Agreements and history are stored by payer, which is either the account or its Smart Wallet
export const useStellarScheduledPaymentsAgreementsQuery = (payerAddress?: string) => {
  const { stellarNetwork, isNetworkSupported } = useStellarNetwork()

  return useQuery({
    queryKey: [...buildStellarScheduledPaymentsQueryKey(stellarNetwork, payerAddress), 'agreements'],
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
    queryKey: [...buildStellarScheduledPaymentsQueryKey(stellarNetwork, payerAddress), 'history'],
    queryFn: () =>
      StellarScheduledPaymentsHelper.getPaymentHistory({
        networkId: stellarNetwork.id,
        payerAddress: payerAddress!,
      }),
    enabled: !!payerAddress && isNetworkSupported,
  })
}

/**
 * Signs a prepared transaction with the account (software key or Ledger) through the dApp signing flow, submits it
 * and waits for its confirmation, resolving with the hash and the contract call return value.
 */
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

      // Keeps the activity list and balances in sync, as any other transaction sent by the app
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

/**
 * Allows the Smart Wallet executor to transfer the agreement token. The spending limit is computed from the contract,
 * not from local data, so it always covers one payment of every active agreement of the token plus the new one.
 */
const useEnsureSmartWalletTokenRule = () => {
  const dispatch = useAppDispatch()
  const submit = useStellarTransactionSubmitter()

  return async ({
    stellarAccount,
    smartWallet,
    tokenContractId,
    amount,
  }: {
    stellarAccount: TAccount<TBSStellarName>
    smartWallet: TStellarSmartWallet
    tokenContractId: string
    amount: string
  }) => {
    const { networkId, executorAddress } = smartWallet
    const params = { networkId, ownerAddress: stellarAccount.address }
    const tokenRule = smartWallet.tokenRules.find(rule => rule.tokenContractId === tokenContractId)
    const agreements = await StellarScheduledPaymentsHelper.getAgreements({
      networkId,
      payerAddress: smartWallet.address,
    })
    const activeAmount = agreements
      .filter(
        agreement =>
          agreement.tokenContractId === tokenContractId &&
          agreement.status !== 'Ended' &&
          !StellarScheduledPaymentsHelper.isCompleted(agreement)
      )
      .reduce((total, agreement) => total + BigInt(agreement.flatAmount), 0n)
    const spendingLimit = (activeAmount + BigInt(amount)).toString()

    const invocation = tokenRule
      ? await StellarSmartWalletHelper.buildSetSpendingLimitInvocation({
          ...params,
          ruleId: tokenRule.ruleId,
          spendingLimit,
        })
      : StellarSmartWalletHelper.buildAddTokenRuleInvocation({
          ...params,
          executorAddress,
          currentLedger: await StellarSmartWalletHelper.getLatestLedger(networkId),
          tokenContractId,
          spendingLimit,
        })

    const transaction = await StellarSmartWalletHelper.buildOwnerInvocationTransaction({ ...params, ...invocation })
    const { returnValue } = await submit({ stellarAccount, ...transaction })

    const ruleId = tokenRule?.ruleId ?? StellarSmartWalletHelper.parseContextRuleId(returnValue)
    const updatedSmartWallet: TStellarSmartWallet = {
      ...smartWallet,
      tokenRules: [
        ...smartWallet.tokenRules.filter(rule => rule.tokenContractId !== tokenContractId),
        { tokenContractId, ruleId, spendingLimit },
      ],
    }

    dispatch(authReducerActions.saveStellarSmartWallet(updatedSmartWallet))
  }
}

// Feedback can be turned off when the caller displays its own success and error states
export const useStellarScheduledPaymentsMutation = ({ withFeedback = true }: { withFeedback?: boolean } = {}) => {
  const { t } = useTranslation('hooks', { keyPrefix: 'useStellarScheduledPaymentsMutation' })
  const queryClient = useQueryClient()
  const { stellarNetwork } = useStellarNetwork()
  const { stellarSmartWalletsRef } = useStellarSmartWalletsSelector()
  const submit = useStellarTransactionSubmitter()
  const ensureSmartWalletTokenRule = useEnsureSmartWalletTokenRule()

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

      await ensureSmartWalletTokenRule({
        stellarAccount,
        smartWallet,
        tokenContractId: action.tokenContractId,
        amount: action.amount,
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

      queryClient.invalidateQueries({ queryKey: buildStellarScheduledPaymentsQueryKey(stellarNetwork, payerAddress) })
      queryClient.invalidateQueries({ queryKey: ['stellar-smart-wallet', stellarNetwork.id, payerAddress] })
    },
  })
}
