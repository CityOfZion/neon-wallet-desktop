import { useMemo } from 'react'

import { BSStellarConstants, type TBSStellarName } from '@cityofzion/bs-stellar'
import { useQueries } from '@tanstack/react-query'
import { match } from 'ts-pattern'

import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { EthereumScheduledPaymentsHelper } from '@renderer/helpers/EthereumScheduledPaymentsHelper'
import { StellarScheduledPaymentsHelper } from '@renderer/helpers/StellarScheduledPaymentsHelper'
import { StringHelper } from '@renderer/helpers/StringHelper'

import type { TEthereumScheduledPaymentsBlockchain, TStellarScheduledPaymentsAgreement } from '@shared/types/helpers'
import type { TAccount, TEthereumScheduledPayment } from '@shared/types/store'

import { useAccountsByBlockchainsSelector } from './useAccountSelector'
import {
  useEthereumSafesSelector,
  useEthereumScheduledPaymentsSelector,
  useLoginSessionSelector,
  useStellarSmartWalletsSelector,
} from './useAuthSelector'
import { useBalances } from './useBalances'
import {
  buildEthereumSafeQueryKey,
  type TEthereumScheduledPaymentsAccount,
  useEthereumNetworks,
} from './useEthereumScheduledPayments'
import { buildStellarQueryKey, useStellarNetwork } from './useStellarScheduledPayments'

export type TScheduledPaymentsOverviewStatus = 'active' | 'due' | 'processing' | 'paused' | 'ended' | 'completed'

// Who pays: the account itself (manual), its Stellar Smart Wallet or its Ethereum / Neo X Safe (both automatic)
export type TScheduledPaymentsOverviewPayerType = 'account' | 'smartWallet' | 'safe'

type TScheduledPaymentsOverviewBase = {
  key: string
  payerType: TScheduledPaymentsOverviewPayerType
  payerAddress: string
  receiver: string
  // Formatted amount, without the token symbol
  amount: string
  tokenSymbol: string
}

export type TScheduledPaymentsOverviewSchedule = TScheduledPaymentsOverviewBase & {
  nextPaymentTimestamp?: number
  paidCount: number
  totalCount: number
  status: TScheduledPaymentsOverviewStatus
} & (
    | {
        blockchain: 'stellar'
        account: TAccount<TBSStellarName>
        agreement: TStellarScheduledPaymentsAgreement
      }
    | {
        blockchain: TEthereumScheduledPaymentsBlockchain
        account: TEthereumScheduledPaymentsAccount
        scheduledPayment: TEthereumScheduledPayment
      }
  )

export type TScheduledPaymentsOverviewPayment = TScheduledPaymentsOverviewBase & {
  blockchain: TBSStellarName | TEthereumScheduledPaymentsBlockchain
  account: TAccount<TBSStellarName> | TEthereumScheduledPaymentsAccount
  // Unix timestamp in seconds
  timestamp: number
  // Only Ethereum and Neo X payments are recorded with their transaction
  transactionHash?: string
  transactionUrl?: string
}

type TStellarPayer = {
  account: TAccount<TBSStellarName>
  payerType: 'account' | 'smartWallet'
  address: string
  isAutomatic: boolean
}

const EVM_BLOCKCHAINS: TEthereumScheduledPaymentsBlockchain[] = ['ethereum', 'neox']
const BLOCKCHAINS: (TBSStellarName | TEthereumScheduledPaymentsBlockchain)[] = ['stellar', ...EVM_BLOCKCHAINS]

const getStellarStatus = (
  agreement: TStellarScheduledPaymentsAgreement,
  isAutomatic: boolean,
  nowInSeconds: number
): TScheduledPaymentsOverviewStatus =>
  match(agreement)
    .with({ status: 'Ended' }, () => 'ended' as const)
    .when(
      value => StellarScheduledPaymentsHelper.isCompleted(value),
      () => 'completed' as const
    )
    .with({ status: 'Paused' }, () => 'paused' as const)
    .when(
      value => isAutomatic && StellarScheduledPaymentsHelper.isAwaitingAutomaticExecution(value, nowInSeconds),
      () => 'processing' as const
    )
    .when(
      value => StellarScheduledPaymentsHelper.isDue(value, nowInSeconds),
      () => 'due' as const
    )
    .otherwise(() => 'active' as const)

const getEthereumStatus = (
  scheduledPayment: TEthereumScheduledPayment,
  paidCount: number,
  nowInSeconds: number
): TScheduledPaymentsOverviewStatus =>
  match(scheduledPayment)
    .with({ status: 'ended' }, () => 'ended' as const)
    .when(
      value => EthereumScheduledPaymentsHelper.isCompleted(value, paidCount),
      () => 'completed' as const
    )
    .with({ status: 'paused' }, () => 'paused' as const)
    .when(
      value => EthereumScheduledPaymentsHelper.isLate(value, paidCount, nowInSeconds),
      () => 'due' as const
    )
    .when(
      value => EthereumScheduledPaymentsHelper.isDue(value, paidCount, nowInSeconds),
      () => 'processing' as const
    )
    .otherwise(() => 'active' as const)

// Query keys match the per-account hooks, so their mutations refresh this data too
export const useScheduledPaymentsOverview = (nowInSeconds: number) => {
  const { accountsByBlockchains } = useAccountsByBlockchainsSelector(BLOCKCHAINS)
  const { stellarNetwork, isNetworkSupported: isStellarNetworkSupported } = useStellarNetwork()
  const { getNetwork: getEthereumNetwork } = useEthereumNetworks()
  const { stellarSmartWallets } = useStellarSmartWalletsSelector()
  const { ethereumSafes } = useEthereumSafesSelector()
  const { ethereumScheduledPayments } = useEthereumScheduledPaymentsSelector()
  const { loginSession } = useLoginSessionSelector()

  const stellarAccounts = useMemo(
    () => accountsByBlockchains.filter(account => account.blockchain === 'stellar') as TAccount<TBSStellarName>[],
    [accountsByBlockchains]
  )
  const ethereumAccounts = useMemo(
    () =>
      accountsByBlockchains.filter(
        account => account.blockchain === 'ethereum' || account.blockchain === 'neox'
      ) as TEthereumScheduledPaymentsAccount[],
    [accountsByBlockchains]
  )

  const ethereumNetworks = EVM_BLOCKCHAINS.map(blockchain => ({ blockchain, network: getEthereumNetwork(blockchain) }))
  const supportedEthereumNetworkIds = ethereumNetworks
    .filter(({ network }) => EthereumScheduledPaymentsHelper.isNetworkSupported(network.networkId))
    .map(({ network }) => network.networkId)
  const supportedEthereumNetworkIdsKey = supportedEthereumNetworkIds.join(',')

  // Smart Wallets are only queried when enabled in this installation, so accounts without one don't cost requests
  const stellarPayers = useMemo<TStellarPayer[]>(() => {
    if (!isStellarNetworkSupported) return []

    const isPasswordLogin = loginSession?.type === 'password'

    return stellarAccounts.flatMap(account => {
      const payers: TStellarPayer[] = [{ account, payerType: 'account', address: account.address, isAutomatic: false }]

      const smartWallet = stellarSmartWallets.find(
        wallet => wallet.ownerAddress === account.address && wallet.networkId === stellarNetwork.id
      )

      if (smartWallet) {
        payers.push({
          account,
          payerType: 'smartWallet',
          address: smartWallet.address,
          isAutomatic: isPasswordLogin && account.type !== 'watch' && smartWallet.scheduledPaymentsRuleId !== undefined,
        })
      }

      return payers
    })
  }, [isStellarNetworkSupported, loginSession?.type, stellarAccounts, stellarNetwork.id, stellarSmartWallets])

  const stellarAgreementsQueries = useQueries({
    queries: stellarPayers.map(payer => ({
      queryKey: [...buildStellarQueryKey('stellar-scheduled-payments', stellarNetwork.id, payer.address), 'agreements'],
      queryFn: () =>
        StellarScheduledPaymentsHelper.getAgreements({ networkId: stellarNetwork.id, payerAddress: payer.address }),
    })),
  })

  const stellarHistoryQueries = useQueries({
    queries: stellarPayers.map(payer => ({
      queryKey: [...buildStellarQueryKey('stellar-scheduled-payments', stellarNetwork.id, payer.address), 'history'],
      queryFn: () =>
        StellarScheduledPaymentsHelper.getPaymentHistory({
          networkId: stellarNetwork.id,
          payerAddress: payer.address,
        }),
    })),
  })

  // Contracts only know the SAC address, so tokens are mapped by it to show their symbols
  const stellarBalances = useBalances(stellarAccounts)

  const stellarSymbolByContractId = useMemo(() => {
    const map = new Map<string, string>()

    if (!isStellarNetworkSupported) return map

    const tokens = [
      BSStellarConstants.NATIVE_TOKEN,
      ...stellarBalances.data.flatMap(balance => balance.tokensBalances.map(({ token }) => token)),
    ]

    tokens.forEach(token => {
      try {
        const contractId = StellarScheduledPaymentsHelper.getTokenContractId(token, stellarNetwork.id)

        if (!map.has(contractId)) map.set(contractId, token.symbol)
      } catch {
        // Tokens that can't be converted to a SAC are not displayed by symbol
      }
    })

    return map
  }, [isStellarNetworkSupported, stellarBalances.data, stellarNetwork.id])

  const getStellarSymbol = (tokenContractId: string) =>
    stellarSymbolByContractId.get(tokenContractId) ?? StringHelper.truncateMiddle(tokenContractId, 10)

  // Schedules whose Safe or owner account were removed from Neon are not shown, as they can't be managed
  const ethereumEntries = useMemo(() => {
    const networkIds = supportedEthereumNetworkIdsKey.split(',')

    return ethereumScheduledPayments.flatMap(scheduledPayment => {
      const blockchain = EthereumScheduledPaymentsHelper.getBlockchain(scheduledPayment.networkId)

      if (!blockchain || !networkIds.includes(scheduledPayment.networkId)) return []

      const safe = ethereumSafes.find(
        ({ address, networkId }) => address === scheduledPayment.safeAddress && networkId === scheduledPayment.networkId
      )
      const account = safe
        ? ethereumAccounts.find(
            account =>
              account.blockchain === blockchain && account.address.toLowerCase() === safe.ownerAddress.toLowerCase()
          )
        : undefined

      return account ? [{ scheduledPayment, account }] : []
    })
  }, [ethereumAccounts, ethereumSafes, ethereumScheduledPayments, supportedEthereumNetworkIdsKey])

  const ethereumPaidCountQueries = useQueries({
    queries: ethereumEntries.map(({ scheduledPayment, account }) => ({
      queryKey: [
        ...buildEthereumSafeQueryKey(scheduledPayment.networkId, scheduledPayment.safeAddress),
        'paid-count',
        scheduledPayment.id,
        scheduledPayment.payments.length,
      ],
      queryFn: async () => {
        const allowance = await EthereumScheduledPaymentsHelper.getAllowance({
          ...getEthereumNetwork(account.blockchain),
          safeAddress: scheduledPayment.safeAddress,
          delegateAddress: scheduledPayment.delegateAddress,
          tokenAddress: EthereumScheduledPaymentsHelper.getTokenAddress(scheduledPayment.token),
        })

        return EthereumScheduledPaymentsHelper.getPaidCount(allowance)
      },
    })),
  })

  const formatStellarAmount = (agreement: TStellarScheduledPaymentsAgreement) =>
    match(agreement.contractType)
      .with('Flat', () => StellarScheduledPaymentsHelper.formatRawAmount(agreement.flatAmount))
      .with('Royalties', () => `${agreement.percentBps / 100}%`)
      .with(
        'Mix',
        () => `${StellarScheduledPaymentsHelper.formatRawAmount(agreement.flatAmount)} + ${agreement.percentBps / 100}%`
      )
      .exhaustive()

  const stellarSchedules: TScheduledPaymentsOverviewSchedule[] = stellarPayers.flatMap((payer, index) =>
    (stellarAgreementsQueries[index]?.data ?? []).map(agreement => ({
      key: `stellar-${payer.address}-${agreement.id}`,
      blockchain: 'stellar' as const,
      account: payer.account,
      agreement,
      payerType: payer.payerType,
      payerAddress: payer.address,
      receiver: agreement.receiver,
      amount: formatStellarAmount(agreement),
      tokenSymbol: getStellarSymbol(agreement.tokenContractId),
      nextPaymentTimestamp:
        agreement.status === 'Ended' ? undefined : StellarScheduledPaymentsHelper.getNextPaymentTimestamp(agreement),
      paidCount: agreement.nextPaymentIndex,
      totalCount: agreement.paymentTimestamps.length,
      status: getStellarStatus(agreement, payer.isAutomatic, nowInSeconds),
    }))
  )

  const ethereumSchedules: TScheduledPaymentsOverviewSchedule[] = ethereumEntries.map(
    ({ scheduledPayment, account }, index) => {
      const paidCount = ethereumPaidCountQueries[index]?.data ?? scheduledPayment.payments.length

      return {
        key: `${account.blockchain}-${scheduledPayment.id}`,
        blockchain: account.blockchain,
        account,
        scheduledPayment,
        payerType: 'safe' as const,
        payerAddress: scheduledPayment.safeAddress,
        receiver: scheduledPayment.receiver,
        amount: EthereumScheduledPaymentsHelper.formatRawAmount(
          scheduledPayment.amount,
          scheduledPayment.token.decimals
        ),
        tokenSymbol: scheduledPayment.token.symbol,
        nextPaymentTimestamp:
          scheduledPayment.status === 'ended'
            ? undefined
            : EthereumScheduledPaymentsHelper.getNextPaymentTimestamp(scheduledPayment, paidCount),
        paidCount,
        totalCount: scheduledPayment.paymentTimestamps.length,
        status: getEthereumStatus(scheduledPayment, paidCount, nowInSeconds),
      }
    }
  )

  const payments: TScheduledPaymentsOverviewPayment[] = [
    ...stellarPayers.flatMap((payer, index) =>
      (stellarHistoryQueries[index]?.data ?? []).map((record, recordIndex) => ({
        key: `stellar-${payer.address}-${record.agreementId}-${record.timestamp}-${recordIndex}`,
        blockchain: 'stellar' as const,
        account: payer.account,
        payerType: payer.payerType,
        payerAddress: payer.address,
        receiver: record.receiver,
        amount: StellarScheduledPaymentsHelper.formatRawAmount(record.amount),
        tokenSymbol: getStellarSymbol(record.tokenContractId),
        timestamp: record.timestamp,
      }))
    ),
    ...ethereumEntries.flatMap(({ scheduledPayment, account }) =>
      scheduledPayment.payments.map(payment => ({
        key: `${account.blockchain}-${payment.hash}`,
        blockchain: account.blockchain,
        account,
        payerType: 'safe' as const,
        payerAddress: scheduledPayment.safeAddress,
        receiver: scheduledPayment.receiver,
        amount: EthereumScheduledPaymentsHelper.formatRawAmount(
          scheduledPayment.amount,
          scheduledPayment.token.decimals
        ),
        tokenSymbol: scheduledPayment.token.symbol,
        timestamp: payment.timestamp,
        transactionHash: payment.hash,
        transactionUrl:
          BlockchainServiceHelper.bsAggregator.blockchainServicesByName[
            account.blockchain
          ].explorerService.buildTransactionUrl(payment.hash) || undefined,
      }))
    ),
  ].sort((firstPayment, secondPayment) => secondPayment.timestamp - firstPayment.timestamp)

  const queries = [...stellarAgreementsQueries, ...stellarHistoryQueries]

  return {
    schedules: [...stellarSchedules, ...ethereumSchedules],
    payments,
    isStellarNetworkSupported,
    unsupportedEthereumBlockchains: ethereumNetworks
      .filter(({ network }) => !supportedEthereumNetworkIds.includes(network.networkId))
      .map(({ blockchain }) => blockchain),
    isLoading: queries.some(query => query.isLoading) || ethereumPaidCountQueries.some(query => query.isLoading),
    isError: queries.some(query => query.isError),
  }
}
