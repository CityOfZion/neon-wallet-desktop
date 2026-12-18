import { useCallback } from 'react'

import { BSBigUnitAmount, type TBSToken, type TTransactionDefault } from '@cityofzion/blockchain-service'
import type { BSEthereum } from '@cityofzion/bs-ethereum'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ethers } from 'ethers'
import { useTranslation } from 'react-i18next'
import { match } from 'ts-pattern'

import { AccountHelper } from '@renderer/helpers/AccountHelper'
import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { EthereumScheduledPaymentsHelper } from '@renderer/helpers/EthereumScheduledPaymentsHelper'
import { LoggerHelper } from '@renderer/helpers/LoggerHelper'
import { ReduxHelper } from '@renderer/helpers/ReduxHelper'
import { ToastHelper } from '@renderer/helpers/ToastHelper'
import { UtilsHelper } from '@renderer/helpers/UtilsHelper'

import { authReducerActions } from '@renderer/store/reducers/auth'
import { thunks } from '@renderer/store/thunks'
import { AppError } from '@shared/helpers/SharedErrorHelper'
import type {
  TEthereumScheduledPaymentsBlockchain,
  TEthereumScheduledPaymentsHelperNetworkParams,
  TEthereumScheduledPaymentsPayload,
  TStellarScheduledPaymentsFrequency,
} from '@shared/types/helpers'
import type { TAccount, TEthereumSafe } from '@shared/types/store'

import {
  useEthereumSafesSelector,
  useEthereumScheduledPaymentsSelector,
  useLoginSessionSelector,
} from './useAuthSelector'
import { useAppDispatch } from './useRedux'
import { useSelectedNetworkByBlockchainSelector } from './useSettingsSelector'

export type TEthereumScheduledPaymentsAccount = TAccount<TEthereumScheduledPaymentsBlockchain>

export type TEthereumScheduledPaymentsAction =
  | {
      type: 'create'
      receiverAddress: string
      token: TBSToken
      // Raw amount in the token decimals
      amount: string
      frequency: TStellarScheduledPaymentsFrequency
      paymentTimestamps: number[]
    }
  | { type: 'pause' | 'resume' | 'end'; scheduledPaymentId: string }

export const buildEthereumSafeQueryKey = (networkId: string, address?: string): string[] =>
  address ? ['ethereum-safe', networkId, address] : ['ethereum-safe', networkId]

const getLoginSessionOrThrow = (errorMessage: string) => {
  const loginSession = ReduxHelper.store.getState().auth.memoryData.loginSession

  // The executor key is only kept by password logins
  if (loginSession?.type !== 'password') throw new AppError(errorMessage)

  return loginSession
}

const decryptExecutorKey = (safe: TEthereumSafe, encryptedPassword: string) =>
  window.api.sendAsync('encryption:decryptBasedEncryptedSecret', {
    value: safe.encryptedExecutorKey,
    encryptedSecret: encryptedPassword,
  })

export const buildEthereumNetworkParams = (network: {
  id: string
  url: string
}): TEthereumScheduledPaymentsHelperNetworkParams => ({
  networkId: network.id,
  rpcUrl: EthereumScheduledPaymentsHelper.getRpcUrl({ networkId: network.id, url: network.url }),
})

export const useEthereumNetworks = () => {
  const { networkByBlockchain, networkByBlockchainRef } = useSelectedNetworkByBlockchainSelector()

  const getNetwork = useCallback(
    (blockchain: TEthereumScheduledPaymentsBlockchain) => buildEthereumNetworkParams(networkByBlockchain[blockchain]),
    [networkByBlockchain]
  )

  // Reads the network when called, for mutations and intervals that outlive a render
  const getCurrentNetwork = useCallback(
    (blockchain: TEthereumScheduledPaymentsBlockchain) =>
      buildEthereumNetworkParams(networkByBlockchainRef.current[blockchain]),
    [networkByBlockchainRef]
  )

  return { getNetwork, getCurrentNetwork }
}

export const useEthereumNetwork = (blockchain: TEthereumScheduledPaymentsBlockchain = 'ethereum') => {
  const { getNetwork } = useEthereumNetworks()
  const network = getNetwork(blockchain)

  return {
    network,
    isNetworkSupported: EthereumScheduledPaymentsHelper.isNetworkSupported(network.networkId),
    nativeTokenSymbol: EthereumScheduledPaymentsHelper.getNativeTokenSymbol(network.networkId),
    executorAmounts: EthereumScheduledPaymentsHelper.getExecutorAmounts(network.networkId),
  }
}

export const useEthereumSafe = (ethereumAccount?: TEthereumScheduledPaymentsAccount) => {
  const { network, isNetworkSupported } = useEthereumNetwork(ethereumAccount?.blockchain)
  const { ethereumSafes } = useEthereumSafesSelector()
  const { loginSession } = useLoginSessionSelector()

  const canOwn = !!ethereumAccount && ethereumAccount.type !== 'watch'
  // Key and hardware logins clear their data when Neon closes, which would lose the executor key
  const isLoginTypeSupported = loginSession?.type === 'password'

  const addressQuery = useQuery({
    queryKey: ['ethereum-safe-address', network.networkId, ethereumAccount?.address],
    queryFn: () =>
      EthereumScheduledPaymentsHelper.getSafeAddress({ ...network, ownerAddress: ethereumAccount!.address }),
    enabled: !!ethereumAccount && isNetworkSupported,
    staleTime: Infinity,
  })

  const address = addressQuery.data
  const safe = ethereumSafes.find(
    ({ address: safeAddress, networkId }) => safeAddress === address && networkId === network.networkId
  )

  const isDeployedQuery = useQuery({
    queryKey: [...buildEthereumSafeQueryKey(network.networkId, address), 'deployed'],
    queryFn: () => EthereumScheduledPaymentsHelper.isDeployed({ ...network, address: address! }),
    enabled: !!address,
  })

  const executorBalanceQuery = useQuery({
    queryKey: [...buildEthereumSafeQueryKey(network.networkId, address), 'executor-balance', safe?.executorAddress],
    queryFn: async () =>
      (
        await EthereumScheduledPaymentsHelper.getBalance({
          ...network,
          address: safe!.executorAddress,
          tokenAddress: EthereumScheduledPaymentsHelper.nativeTokenAddress,
        })
      ).toString(),
    enabled: !!address && !!safe,
  })

  const executorRawBalance = executorBalanceQuery.data

  return {
    address,
    safe,
    isNetworkSupported,
    isLoginTypeSupported,
    canOwn,
    isDeployed: isDeployedQuery.data,
    isAutomationReady: canOwn && isLoginTypeSupported && !!safe && isDeployedQuery.data === true,
    executorBalance:
      executorRawBalance === undefined
        ? undefined
        : EthereumScheduledPaymentsHelper.formatRawAmount(executorRawBalance, 18),
    isExecutorBalanceLow:
      executorRawBalance !== undefined &&
      EthereumScheduledPaymentsHelper.isExecutorBalanceLow(network.networkId, BigInt(executorRawBalance)),
  }
}

export const useEthereumSafeBalancesQuery = (
  blockchain: TEthereumScheduledPaymentsBlockchain,
  address: string | undefined,
  tokens: TBSToken[]
) => {
  const { network } = useEthereumNetwork(blockchain)
  const tokenAddresses = tokens.map(token => EthereumScheduledPaymentsHelper.getTokenAddress(token))

  return useQuery({
    queryKey: [...buildEthereumSafeQueryKey(network.networkId, address), 'balances', tokenAddresses],
    queryFn: async () => {
      const balances = await Promise.all(
        tokenAddresses.map(async tokenAddress => {
          const balance = await EthereumScheduledPaymentsHelper.getBalance({
            ...network,
            address: address!,
            tokenAddress,
          })

          return [tokenAddress, balance.toString()] as const
        })
      )

      return new Map<string, string>(balances)
    },
    enabled: !!address && tokenAddresses.length > 0,
  })
}

// Payments made are read from each delegate allowance nonce, so other installations are counted too
export const useEthereumScheduledPaymentsQuery = (
  blockchain: TEthereumScheduledPaymentsBlockchain,
  safeAddress?: string
) => {
  const { network } = useEthereumNetwork(blockchain)
  const { ethereumScheduledPayments } = useEthereumScheduledPaymentsSelector()

  const scheduledPayments = [...ethereumScheduledPayments]
    .filter(
      scheduledPayment =>
        scheduledPayment.safeAddress === safeAddress && scheduledPayment.networkId === network.networkId
    )
    .sort((firstScheduledPayment, secondScheduledPayment) =>
      secondScheduledPayment.createdAt.localeCompare(firstScheduledPayment.createdAt)
    )

  const paidCountsQuery = useQuery({
    queryKey: [
      ...buildEthereumSafeQueryKey(network.networkId, safeAddress),
      'paid-counts',
      scheduledPayments.map(({ id, payments }) => `${id}:${payments.length}`),
    ],
    queryFn: async () => {
      const paidCounts = await Promise.all(
        scheduledPayments.map(async scheduledPayment => {
          const allowance = await EthereumScheduledPaymentsHelper.getAllowance({
            ...network,
            safeAddress: safeAddress!,
            delegateAddress: scheduledPayment.delegateAddress,
            tokenAddress: EthereumScheduledPaymentsHelper.getTokenAddress(scheduledPayment.token),
          })

          return [scheduledPayment.id, EthereumScheduledPaymentsHelper.getPaidCount(allowance)] as const
        })
      )

      return new Map<string, number>(paidCounts)
    },
    enabled: !!safeAddress && scheduledPayments.length > 0,
  })

  return {
    scheduledPayments,
    paidCountById: paidCountsQuery.data,
    isLoading: paidCountsQuery.isLoading,
    isError: paidCountsQuery.isError,
  }
}

// The service only sends through the selected RPC, so on anti-MEV RPCs (Neo X) software keys sign here
export const useEthereumTransactionSender = () => {
  const { t } = useTranslation('hooks', { keyPrefix: 'useEthereumTransactionSender' })
  const { t: tBlockchain } = useTranslation('common', { keyPrefix: 'blockchain' })
  const dispatch = useAppDispatch()
  const { getCurrentNetwork } = useEthereumNetworks()

  return useCallback(
    async ({
      ethereumAccount,
      payload,
    }: {
      ethereumAccount: TEthereumScheduledPaymentsAccount
      payload: TEthereumScheduledPaymentsPayload
    }) => {
      const network = getCurrentNetwork(ethereumAccount.blockchain)
      // Neo X extends the Ethereum service, so both are used through the Ethereum service API
      const service = BlockchainServiceHelper.bsAggregator.blockchainServicesByName[
        ethereumAccount.blockchain
      ] as unknown as BSEthereum<TEthereumScheduledPaymentsBlockchain, string>

      if (service.network.id !== network.networkId) {
        throw new Error(`${service.name} service is on ${service.network.id} instead of ${network.networkId}`)
      }

      const isSelectedRpcUsable = service.network.url === network.rpcUrl

      // The Ledger is only reachable through the service, which would send through the anti-MEV RPC
      if (!isSelectedRpcUsable && ethereumAccount.type === 'hardware') {
        throw new AppError(t('hardwareAntiMevMessage', { blockchain: tBlockchain(ethereumAccount.blockchain) }))
      }

      const senderAccount = await AccountHelper.getServiceAccount(ethereumAccount)
      let pendingTransaction: TTransactionDefault<TEthereumScheduledPaymentsBlockchain>

      if (isSelectedRpcUsable) {
        pendingTransaction = await service.sendTransactionPayload({ senderAccount, payload })
      } else {
        const signer = new ethers.Wallet(senderAccount.key, EthereumScheduledPaymentsHelper.getProvider(network))
        const transaction = await signer.sendTransaction({
          to: payload.to,
          data: payload.data,
          value: payload.value ? BigInt(payload.value) : undefined,
        })
        const gasPrice = transaction.maxFeePerGas ?? transaction.gasPrice

        pendingTransaction = {
          blockchain: ethereumAccount.blockchain,
          isPending: true,
          relatedAddress: ethereumAccount.address,
          txId: transaction.hash,
          txIdUrl: service.explorerService.buildTransactionUrl(transaction.hash),
          date: new Date().toJSON(),
          networkFeeAmount: new BSBigUnitAmount((transaction.gasLimit * gasPrice).toString(), 18)
            .toHuman()
            .toFormatted(),
          view: 'default',
          events: [],
        }
      }

      dispatch(thunks.waitPendingTransaction({ pendingTransaction }))

      await EthereumScheduledPaymentsHelper.waitForTransaction({ ...network, hash: pendingTransaction.txId })

      return pendingTransaction.txId
    },
    [dispatch, getCurrentNetwork, t, tBlockchain]
  )
}

// Resumes from the last completed step. The executor key is saved before funding, so funds never go to a lost key.
export const useEthereumSafeSetupMutation = () => {
  const { t } = useTranslation('hooks', { keyPrefix: 'useEthereumSafeSetupMutation' })
  const dispatch = useAppDispatch()
  const queryClient = useQueryClient()
  const { getCurrentNetwork } = useEthereumNetworks()
  const { ethereumSafesRef } = useEthereumSafesSelector()
  const send = useEthereumTransactionSender()

  return useMutation({
    mutationKey: ['ethereum-safe-setup'],
    mutationFn: async ({ ethereumAccount }: { ethereumAccount: TEthereumScheduledPaymentsAccount }) => {
      const loginSession = getLoginSessionOrThrow(t('errorMessage'))
      const network = getCurrentNetwork(ethereumAccount.blockchain)
      const address = await EthereumScheduledPaymentsHelper.getSafeAddress({
        ...network,
        ownerAddress: ethereumAccount.address,
      })

      // Published one at a time, as the Safe creation needs both of them
      for (const payload of await EthereumScheduledPaymentsHelper.buildMissingModulesPayloads(network)) {
        await send({ ethereumAccount, payload })
      }

      if (!(await EthereumScheduledPaymentsHelper.isDeployed({ ...network, address }))) {
        await send({
          ethereumAccount,
          payload: EthereumScheduledPaymentsHelper.buildCreateSafePayload({
            networkId: network.networkId,
            ownerAddress: ethereumAccount.address,
          }),
        })
      }

      let safe = ethereumSafesRef.current.find(
        ({ address: safeAddress, networkId }) => safeAddress === address && networkId === network.networkId
      )

      if (!safe) {
        const executorWallet = ethers.Wallet.createRandom()
        const encryptedExecutorKey = await window.api.sendAsync('encryption:encryptBasedEncryptedSecret', {
          value: executorWallet.privateKey,
          encryptedSecret: loginSession.encryptedPassword,
        })

        safe = {
          address,
          ownerAddress: ethereumAccount.address,
          networkId: network.networkId,
          executorAddress: executorWallet.address,
          encryptedExecutorKey,
          nextDelegateIndex: 0,
        } satisfies TEthereumSafe

        dispatch(authReducerActions.saveEthereumSafe(safe))
      }

      const executorBalance = await EthereumScheduledPaymentsHelper.getBalance({
        ...network,
        address: safe.executorAddress,
        tokenAddress: EthereumScheduledPaymentsHelper.nativeTokenAddress,
      })

      if (EthereumScheduledPaymentsHelper.isExecutorBalanceLow(network.networkId, executorBalance)) {
        const executorAmounts = EthereumScheduledPaymentsHelper.getExecutorAmounts(network.networkId)

        await send({
          ethereumAccount,
          payload: EthereumScheduledPaymentsHelper.buildFundExecutorPayload({
            executorAddress: safe.executorAddress,
            amount: executorBalance === 0n ? executorAmounts.startingBalance : executorAmounts.topUpAmount,
          }),
        })
      }

      return { address, networkId: network.networkId }
    },
    onSuccess: () => {
      ToastHelper.success({ message: t('successMessage') })
    },
    onError: error => {
      LoggerHelper.sentry(error, { where: 'useEthereumSafeSetupMutation' })
      ToastHelper.error({ message: AppError.buildMessageWithCause(error, t('errorMessage')), duration: 12000 })
    },
    onSettled: (_data, _error, { ethereumAccount }) => {
      queryClient.invalidateQueries({
        queryKey: buildEthereumSafeQueryKey(getCurrentNetwork(ethereumAccount.blockchain).networkId),
      })
    },
  })
}

export const useEthereumSafeTransferMutation = () => {
  const { t } = useTranslation('hooks', { keyPrefix: 'useEthereumSafeTransferMutation' })
  const queryClient = useQueryClient()
  const { getCurrentNetwork } = useEthereumNetworks()
  const send = useEthereumTransactionSender()

  return useMutation({
    mutationKey: ['ethereum-safe-transfer'],
    mutationFn: async ({
      ethereumAccount,
      safe,
      type,
      token,
      amount,
    }: {
      ethereumAccount: TEthereumScheduledPaymentsAccount
      safe: { address: string; executorAddress?: string }
      type: 'deposit' | 'withdraw' | 'topUp'
      token?: TBSToken
      // Raw amount in the token decimals
      amount?: string
    }) => {
      const payload = match(type)
        .with('deposit', () =>
          EthereumScheduledPaymentsHelper.buildDepositPayload({
            safeAddress: safe.address,
            tokenAddress: EthereumScheduledPaymentsHelper.getTokenAddress(token!),
            amount: amount!,
          })
        )
        .with('withdraw', () =>
          EthereumScheduledPaymentsHelper.buildWithdrawPayload({
            safeAddress: safe.address,
            ownerAddress: ethereumAccount.address,
            tokenAddress: EthereumScheduledPaymentsHelper.getTokenAddress(token!),
            amount: amount!,
          })
        )
        .with('topUp', () =>
          EthereumScheduledPaymentsHelper.buildFundExecutorPayload({
            executorAddress: safe.executorAddress!,
            amount: EthereumScheduledPaymentsHelper.getExecutorAmounts(
              getCurrentNetwork(ethereumAccount.blockchain).networkId
            ).topUpAmount,
          })
        )
        .exhaustive()

      return send({ ethereumAccount, payload })
    },
    onSuccess: (_data, { type, ethereumAccount }) => {
      ToastHelper.success({
        message: t(`successMessages.${type}`, {
          symbol: EthereumScheduledPaymentsHelper.getNativeTokenSymbol(
            getCurrentNetwork(ethereumAccount.blockchain).networkId
          ),
        }),
      })
    },
    onError: (error, { type }) => {
      LoggerHelper.sentry(error, { where: 'useEthereumSafeTransferMutation', operation: type })
      ToastHelper.error({ message: AppError.buildMessageWithCause(error, t('errorMessage')), duration: 12000 })
    },
    onSettled: (_data, _error, { ethereumAccount, safe }) => {
      queryClient.invalidateQueries({
        queryKey: buildEthereumSafeQueryKey(getCurrentNetwork(ethereumAccount.blockchain).networkId, safe.address),
      })
    },
  })
}

// Pausing only stops the executor, so it's local. Creating and ending are signed by the owner.
export const useEthereumScheduledPaymentsMutation = ({ withFeedback = true }: { withFeedback?: boolean } = {}) => {
  const { t } = useTranslation('hooks', { keyPrefix: 'useEthereumScheduledPaymentsMutation' })
  const dispatch = useAppDispatch()
  const queryClient = useQueryClient()
  const { getCurrentNetwork } = useEthereumNetworks()
  const { ethereumSafesRef } = useEthereumSafesSelector()
  const { ethereumScheduledPaymentsRef } = useEthereumScheduledPaymentsSelector()
  const send = useEthereumTransactionSender()

  const getSafeOrThrow = async (
    ethereumAccount: TEthereumScheduledPaymentsAccount,
    network: TEthereumScheduledPaymentsHelperNetworkParams
  ) => {
    const address = await EthereumScheduledPaymentsHelper.getSafeAddress({
      ...network,
      ownerAddress: ethereumAccount.address,
    })
    const safe = ethereumSafesRef.current.find(
      ({ address: safeAddress, networkId }) => safeAddress === address && networkId === network.networkId
    )

    if (!safe) throw new AppError(t('safeNotEnabledMessage'))

    return safe
  }

  return useMutation({
    mutationKey: ['ethereum-scheduled-payments'],
    mutationFn: async ({
      ethereumAccount,
      action,
    }: {
      ethereumAccount: TEthereumScheduledPaymentsAccount
      action: TEthereumScheduledPaymentsAction
    }) => {
      const network = getCurrentNetwork(ethereumAccount.blockchain)
      const safe = await getSafeOrThrow(ethereumAccount, network)

      if (action.type === 'create') {
        const loginSession = getLoginSessionOrThrow(t('errorMessage'))
        const executorKey = await decryptExecutorKey(safe, loginSession.encryptedPassword)
        const delegateIndex = safe.nextDelegateIndex
        const delegateAddress = EthereumScheduledPaymentsHelper.deriveDelegateWallet(executorKey, delegateIndex).address

        // The index is reserved before sending, so a failed attempt never reuses a delegate with an allowance
        dispatch(authReducerActions.saveEthereumSafe({ ...safe, nextDelegateIndex: delegateIndex + 1 }))

        const hash = await send({
          ethereumAccount,
          payload: EthereumScheduledPaymentsHelper.buildAddSchedulePayload({
            networkId: network.networkId,
            safeAddress: safe.address,
            ownerAddress: ethereumAccount.address,
            delegateAddress,
            tokenAddress: EthereumScheduledPaymentsHelper.getTokenAddress(action.token),
            amount: action.amount,
            frequency: action.frequency,
            firstPaymentTimestamp: action.paymentTimestamps[0],
          }),
        })

        dispatch(
          authReducerActions.saveEthereumScheduledPayment({
            id: UtilsHelper.uuid(),
            safeAddress: safe.address,
            networkId: network.networkId,
            delegateIndex,
            delegateAddress,
            receiver: action.receiverAddress,
            token: action.token,
            amount: action.amount,
            frequency: action.frequency,
            paymentTimestamps: action.paymentTimestamps,
            status: 'active',
            createdAt: new Date().toJSON(),
            payments: [],
          })
        )

        return { action, hash }
      }

      const scheduledPayment = ethereumScheduledPaymentsRef.current.find(({ id }) => id === action.scheduledPaymentId)

      if (!scheduledPayment) throw new AppError(t('errorMessage'))

      if (action.type === 'end') {
        const hash = await send({
          ethereumAccount,
          payload: EthereumScheduledPaymentsHelper.buildEndSchedulePayload({
            networkId: network.networkId,
            safeAddress: safe.address,
            ownerAddress: ethereumAccount.address,
            delegateAddress: scheduledPayment.delegateAddress,
          }),
        })

        dispatch(authReducerActions.saveEthereumScheduledPayment({ ...scheduledPayment, status: 'ended' }))

        return { action, hash }
      }

      dispatch(
        authReducerActions.saveEthereumScheduledPayment({
          ...scheduledPayment,
          status: action.type === 'pause' ? 'paused' : 'active',
        })
      )

      return { action, hash: undefined }
    },
    onSuccess: ({ action }) => {
      if (!withFeedback) return

      ToastHelper.success({ message: t(`successMessages.${action.type}`) })
    },
    onError: (error, { action }) => {
      LoggerHelper.sentry(error, { where: 'useEthereumScheduledPaymentsMutation', operation: action.type })

      if (!withFeedback) return

      ToastHelper.error({ message: AppError.buildMessageWithCause(error, t('errorMessage')), duration: 12000 })
    },
    onSettled: (_data, _error, { ethereumAccount }) => {
      queryClient.invalidateQueries({
        queryKey: buildEthereumSafeQueryKey(getCurrentNetwork(ethereumAccount.blockchain).networkId),
      })
    },
  })
}
