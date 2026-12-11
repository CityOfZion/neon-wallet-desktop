import { type ReactNode, useEffect, useRef, useState } from 'react'

import type { QueryFilters } from '@tanstack/react-query'
import * as dateFns from 'date-fns'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { match, P } from 'ts-pattern'

import { Banner } from '@renderer/components/Banner'
import { BlockchainIcon } from '@renderer/components/BlockchainIcon'
import { Button } from '@renderer/components/Button'
import { IconButton } from '@renderer/components/IconButton'
import { RefreshAction } from '@renderer/components/RefreshAction'
import { Separator } from '@renderer/components/Separator'
import { Tooltip } from '@renderer/components/Tooltip'
import { TransactionActivityListItemsColumn } from '@renderer/components/TransactionActivityList/TransactionActivityListItemsColumn'
import { TransactionActivityListItemsColumnDataAddress } from '@renderer/components/TransactionActivityList/TransactionActivityListItemsColumnDataAddress'
import { TransactionActivityListItemsHeaderContentDetails } from '@renderer/components/TransactionActivityList/TransactionActivityListItemsHeaderContentDetails'
import { TransactionActivityListSkeleton } from '@renderer/components/TransactionActivityList/TransactionActivityListSkeleton'
import { TransactionActivityListTooltip } from '@renderer/components/TransactionActivityList/TransactionActivityListTooltip'

import { ClipboardHelper } from '@renderer/helpers/ClipboardHelper'
import { DateHelper } from '@renderer/helpers/DateHelper'
import { StringHelper } from '@renderer/helpers/StringHelper'
import { StyleHelper } from '@renderer/helpers/StyleHelper'
import { TestHelper } from '@renderer/helpers/TestHelper'

import { useAccountsMapSelector } from '@renderer/hooks/useAccountSelector'
import { useConfirmAction } from '@renderer/hooks/useConfirmAction'
import { useEthereumScheduledPaymentsMutation } from '@renderer/hooks/useEthereumScheduledPayments'
import {
  type TScheduledPaymentsOverviewPayment,
  type TScheduledPaymentsOverviewSchedule,
  type TScheduledPaymentsOverviewStatus,
  useScheduledPaymentsOverview,
} from '@renderer/hooks/useScheduledPaymentsOverview'
import { useLanguageSelector } from '@renderer/hooks/useSettingsSelector'
import { useStellarScheduledPaymentsMutation } from '@renderer/hooks/useStellarScheduledPayments'
import { useTransactionActivityList } from '@renderer/hooks/useTransactionActivityList'

import MdOutlineContentCopy from '@renderer/assets/images/md-outline-content-copy.svg?react'
import TbAlertTriangle from '@renderer/assets/images/tb-alert-triangle.svg?react'
import TbChevronRight from '@renderer/assets/images/tb-chevron-right.svg?react'
import TbClock from '@renderer/assets/images/tb-clock.svg?react'
import TbFilledPlayerPause from '@renderer/assets/images/tb-filled-player-pause.svg?react'
import TbFilledPlayerPlay from '@renderer/assets/images/tb-filled-player-play.svg?react'
import TbFilledPlayerStop from '@renderer/assets/images/tb-filled-player-stop.svg?react'
import TbHourglass from '@renderer/assets/images/tb-hourglass.svg?react'
import TbList from '@renderer/assets/images/tb-list.svg?react'

import { TransactionActivityListProvider } from '@renderer/contexts/TransactionActivityListContext'
import { SharedAccountHelper } from '@shared/helpers/SharedAccountHelper'
import type { TTransactionActivityListItemColumnSize } from '@shared/types/contexts'

import type { TScheduledPaymentsBlockchain } from './constants'

type TGroup<T> = {
  key: string
  label: string
  items: T[]
}

type TScheduleAction = 'execute' | 'pause' | 'resume' | 'end'

// Only the scheduled payments data (contracts, Smart Wallets and Safes) is refreshed, not the whole wallet
const REFRESH_QUERY_PREFIXES = ['stellar-scheduled-payments', 'stellar-smart-wallet', 'ethereum-safe']
const REFRESH_FILTERS: QueryFilters = {
  predicate: query => REFRESH_QUERY_PREFIXES.includes(String(query.queryKey[0])),
}

const NOW_REFRESH_INTERVAL_IN_MS = 30_000

const statusClassNameByStatus: Record<TScheduledPaymentsOverviewStatus, string> = {
  active: 'text-neon',
  due: 'text-yellow',
  processing: 'text-neon',
  paused: 'text-gray-100',
  ended: 'text-gray-300',
  completed: 'text-gray-300',
}

// Same breakpoints as the transaction activity list
const getColumnSize = (width: number): TTransactionActivityListItemColumnSize =>
  match(width)
    .when(
      value => value <= 822,
      () => 'xs' as const
    )
    .when(
      value => value <= 914,
      () => 'sm' as const
    )
    .when(
      value => value <= 1008,
      () => 'md' as const
    )
    .when(
      value => value <= 1120,
      () => 'lg' as const
    )
    .otherwise(() => 'xl' as const)

const groupByDay = <T,>(
  items: T[],
  getTimestamp: (item: T) => number | undefined,
  formatDate: (date: Date) => string,
  undatedLabel: string
): TGroup<T>[] => {
  const groups = new Map<string, TGroup<T>>()

  items.forEach(item => {
    const timestamp = getTimestamp(item)
    const key = timestamp === undefined ? 'undated' : dateFns.format(new Date(timestamp * 1000), 'yyyy-MM-dd')

    if (!groups.has(key)) {
      groups.set(key, {
        key,
        label: timestamp === undefined ? undatedLabel : formatDate(new Date(timestamp * 1000)),
        items: [],
      })
    }

    groups.get(key)!.items.push(item)
  })

  return [...groups.values()]
}

const BlockchainChip = ({ blockchain }: { blockchain: TScheduledPaymentsBlockchain }) => {
  const { t: tCommonBlockchain } = useTranslation('common', { keyPrefix: 'blockchain' })
  const blockchainName = tCommonBlockchain(blockchain)

  return (
    <TransactionActivityListTooltip data={blockchainName} className="relative -top-2">
      <div className="flex h-full w-20 max-w-20 min-w-20 items-center justify-center gap-x-1 rounded-sm bg-gray-700 px-1">
        <BlockchainIcon blockchain={blockchain} className="min-size-3 max-size-3 size-3" />

        <span className="inline-block truncate text-white">{blockchainName}</span>
      </div>
    </TransactionActivityListTooltip>
  )
}

const DayGroup = ({ label, children }: { label: string; children: ReactNode }) => (
  <li className="flex w-full flex-col">
    <h4 className="flex h-10 max-h-10 min-h-10 items-center font-medium text-white">{label}</h4>

    <Separator className="h-px max-h-px min-h-px" containerClassName="mb-2" />

    <ul className="flex flex-col gap-y-4">{children}</ul>
  </li>
)

const EmptyState = ({ title }: { title: string }) => (
  <div className="my-8 flex flex-col items-center text-center">
    <TbAlertTriangle aria-hidden className="text-blue mb-2 size-12" />
    <p className="text-gray-300">{title}</p>
  </div>
)

const ItemColumns = ({ item }: { item: TScheduledPaymentsOverviewSchedule | TScheduledPaymentsOverviewPayment }) => {
  const { t } = useTranslation('pages', { keyPrefix: 'stellarScheduledPayments.overview' })
  const { accountsMapRef } = useAccountsMapSelector()

  const receiverAccount = accountsMapRef.current.get(
    SharedAccountHelper.buildAccountKey({ address: item.receiver, blockchain: item.blockchain })
  )

  return (
    <div className="ml-20 flex h-14 max-h-14 min-h-14 items-center gap-x-2 overflow-x-auto overflow-y-hidden pr-2 pl-4 whitespace-nowrap">
      <TransactionActivityListItemsColumn
        label={t('columns.accountLabel')}
        data={
          <TransactionActivityListItemsColumnDataAddress
            address={item.account.address}
            accountName={item.account.name}
          />
        }
      />

      <TransactionActivityListItemsColumn
        label={t('columns.paidFromLabel')}
        data={
          <TransactionActivityListTooltip data={item.payerAddress}>
            <span className="inline-block truncate">{t(`payerTypes.${item.payerType}`)}</span>
          </TransactionActivityListTooltip>
        }
      />

      <TransactionActivityListItemsColumn
        label={t('columns.toLabel')}
        data={
          <TransactionActivityListItemsColumnDataAddress address={item.receiver} accountName={receiverAccount?.name} />
        }
      />

      <TransactionActivityListItemsColumn label={t('columns.amountLabel')} data={item.amount} />

      <TransactionActivityListItemsColumn label={t('columns.tokenLabel')} data={item.tokenSymbol} />
    </div>
  )
}

type TScheduleItemProps = {
  schedule: TScheduledPaymentsOverviewSchedule
  pendingAction?: TScheduleAction
  isActionDisabled: boolean
  onAction: (schedule: TScheduledPaymentsOverviewSchedule, action: TScheduleAction) => void
}

const ScheduleItem = ({ schedule, pendingAction, isActionDisabled, onAction }: TScheduleItemProps) => {
  const { t } = useTranslation('pages', { keyPrefix: 'stellarScheduledPayments' })
  const { language } = useLanguageSelector()

  const { status } = schedule
  const isDisabled = isActionDisabled || schedule.account.type === 'watch'
  // Ethereum payments are only executed by the Safe executor
  const isPayable = schedule.blockchain === 'stellar' && status === 'due'
  // Royalty-based Stellar payments need the receiver revenue, which Neon doesn't know
  const isFlat = schedule.blockchain !== 'stellar' || schedule.agreement.contractType === 'Flat'

  const buttonProps = (action: TScheduleAction) => ({
    type: 'button' as const,
    variant: 'text-slim' as const,
    textClassName: 'text-xs',
    className: 'h-6',
    loading: pendingAction === action,
    disabled: isDisabled,
    onClick: () => onAction(schedule, action),
  })

  return (
    <li className="flex w-full flex-col" {...TestHelper.buildTestObject('scheduled-payments-schedule', schedule.key)}>
      <div className="flex h-8.5 max-h-8.5 min-h-8.5 w-full items-center gap-x-2">
        <BlockchainChip blockchain={schedule.blockchain} />

        <div className="bg-asphalt flex size-full min-w-0 items-center justify-between gap-x-2 rounded-sm px-1">
          <div className="flex min-w-0 items-center gap-x-3 overflow-hidden whitespace-nowrap">
            <TransactionActivityListItemsHeaderContentDetails
              label={t('overview.nextPaymentLabel')}
              data={
                schedule.nextPaymentTimestamp === undefined
                  ? '-'
                  : DateHelper.formatLocalized(new Date(schedule.nextPaymentTimestamp * 1000), {
                      format: 'p',
                      language,
                    })
              }
              icon={<TbClock aria-hidden />}
            />

            <TransactionActivityListItemsHeaderContentDetails
              label={t('overview.progressLabel')}
              data={t('agreements.progressValue', { paid: schedule.paidCount, total: schedule.totalCount })}
              icon={<TbList aria-hidden />}
            />

            <TransactionActivityListItemsHeaderContentDetails
              label={t('agreements.statusColumn')}
              data={
                <span className={StyleHelper.mergeStyles(statusClassNameByStatus[status])}>
                  {t(`agreements.statuses.${status}`)}
                </span>
              }
              icon={<TbHourglass aria-hidden className={statusClassNameByStatus[status]} />}
            />
          </div>

          <div className="flex shrink-0 items-center gap-x-1">
            {isPayable && (
              <Tooltip
                title={isFlat ? '' : t('agreements.unsupportedTypeTooltip')}
                variant="black"
                delayDuration={0}
                contentProps={{ className: 'max-w-48' }}
              >
                <div>
                  <Button
                    {...buttonProps('execute')}
                    label={t('agreements.payButtonLabel')}
                    disabled={isDisabled || !isFlat}
                  />
                </div>
              </Tooltip>
            )}

            {(status === 'active' || status === 'due' || status === 'processing') && (
              <TransactionActivityListTooltip data={t('agreements.pauseButtonLabel')}>
                <IconButton
                  aria-label={t('agreements.pauseButtonLabel')}
                  size="sm"
                  compacted
                  colorSchema="gray"
                  icon={<TbFilledPlayerPause aria-hidden />}
                  loading={pendingAction === 'pause'}
                  disabled={isDisabled}
                  onClick={() => onAction(schedule, 'pause')}
                />
              </TransactionActivityListTooltip>
            )}

            {status === 'paused' && (
              <TransactionActivityListTooltip data={t('agreements.resumeButtonLabel')}>
                <IconButton
                  aria-label={t('agreements.resumeButtonLabel')}
                  size="sm"
                  compacted
                  colorSchema="neon"
                  icon={<TbFilledPlayerPlay aria-hidden />}
                  loading={pendingAction === 'resume'}
                  disabled={isDisabled}
                  onClick={() => onAction(schedule, 'resume')}
                />
              </TransactionActivityListTooltip>
            )}

            {status !== 'ended' && status !== 'completed' && (
              <TransactionActivityListTooltip data={t('agreements.endButtonLabel')}>
                <IconButton
                  aria-label={t('agreements.endButtonLabel')}
                  size="sm"
                  compacted
                  colorSchema="error"
                  icon={<TbFilledPlayerStop aria-hidden />}
                  loading={pendingAction === 'end'}
                  disabled={isDisabled}
                  onClick={() => onAction(schedule, 'end')}
                />
              </TransactionActivityListTooltip>
            )}
          </div>
        </div>
      </div>

      <ItemColumns item={schedule} />
    </li>
  )
}

const PaymentItem = ({ payment }: { payment: TScheduledPaymentsOverviewPayment }) => {
  const { t: tTransactions } = useTranslation('components', { keyPrefix: 'transactionActivityList.items' })
  const { language } = useLanguageSelector()

  const content = (
    <div className="bg-asphalt flex size-full min-w-0 items-center justify-between gap-x-2 rounded-sm px-1">
      <TransactionActivityListItemsHeaderContentDetails
        label={DateHelper.formatLocalized(new Date(payment.timestamp * 1000), { format: 'Pp', language })}
        data={DateHelper.formatLocalized(new Date(payment.timestamp * 1000), { format: 'p', language })}
        icon={<TbClock aria-hidden />}
      />

      {payment.transactionHash && (
        <div className="flex shrink-0 items-center gap-x-1 whitespace-nowrap text-gray-300">
          <div className="flex items-center gap-x-1" onClick={event => event.preventDefault()}>
            <TransactionActivityListTooltip data={payment.transactionHash}>
              <span>
                {tTransactions('txIdLabel')}{' '}
                <span className="text-gray-100">{StringHelper.truncateStart(payment.transactionHash, 8)}</span>
              </span>
            </TransactionActivityListTooltip>

            <TransactionActivityListTooltip data={tTransactions('copyTxIdLabel')}>
              <IconButton
                aria-label={tTransactions('copyTxIdLabel')}
                size="xs"
                compacted
                icon={<MdOutlineContentCopy aria-hidden className="text-neon" />}
                onClick={() => ClipboardHelper.write(payment.transactionHash!)}
              />
            </TransactionActivityListTooltip>
          </div>

          {payment.transactionUrl && <TbChevronRight aria-hidden className="text-neon -ml-1 size-4 min-w-4" />}
        </div>
      )}
    </div>
  )

  return (
    <li className="flex w-full flex-col">
      <div className="flex h-8.5 max-h-8.5 min-h-8.5 w-full items-center gap-x-2">
        <BlockchainChip blockchain={payment.blockchain} />

        {payment.transactionUrl ? (
          <Link to={payment.transactionUrl} target="_blank" className="block h-full w-full min-w-0 cursor-pointer">
            {content}
          </Link>
        ) : (
          content
        )}
      </div>

      <ItemColumns item={payment} />
    </li>
  )
}

const Content = () => {
  const { t } = useTranslation('pages', { keyPrefix: 'stellarScheduledPayments' })
  const { t: tTransactionList } = useTranslation('components', { keyPrefix: 'transactionActivityList' })
  const { t: tBlockchain } = useTranslation('common', { keyPrefix: 'blockchain' })
  const { language } = useLanguageSelector()
  const { setItemColumnSize } = useTransactionActivityList()
  const { confirmAction } = useConfirmAction()
  const stellarMutation = useStellarScheduledPaymentsMutation()
  const ethereumMutation = useEthereumScheduledPaymentsMutation()

  const scrollRef = useRef<HTMLDivElement>(null)
  const [nowInSeconds, setNowInSeconds] = useState(() => Date.now() / 1000)

  const { schedules, payments, isStellarNetworkSupported, unsupportedEthereumBlockchains, isLoading, isError } =
    useScheduledPaymentsOverview(nowInSeconds)

  useEffect(() => {
    const interval = setInterval(() => setNowInSeconds(Date.now() / 1000), NOW_REFRESH_INTERVAL_IN_MS)

    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    const scrollElement = scrollRef.current

    if (!scrollElement) return

    const resizeObserver = new ResizeObserver(([entry]) => {
      if (entry) setItemColumnSize(getColumnSize(entry.contentRect.width))
    })

    resizeObserver.observe(scrollElement)

    return () => resizeObserver.disconnect()
  }, [setItemColumnSize])

  const formatDate = (date: Date) =>
    DateHelper.formatLocalized(date, { format: tTransactionList('dateRange.formatExtendedDate'), language })

  const scheduleGroups = groupByDay(
    [...schedules].sort(
      (firstSchedule, secondSchedule) =>
        (firstSchedule.nextPaymentTimestamp ?? Infinity) - (secondSchedule.nextPaymentTimestamp ?? Infinity)
    ),
    schedule => schedule.nextPaymentTimestamp,
    formatDate,
    t('overview.finishedGroupLabel')
  )
  const paymentGroups = groupByDay(payments, payment => payment.timestamp, formatDate, '')

  const dueCount = schedules.filter(schedule => schedule.status === 'due' && schedule.blockchain === 'stellar').length
  const isMutationPending = stellarMutation.isPending || ethereumMutation.isPending

  const getPendingAction = (schedule: TScheduledPaymentsOverviewSchedule): TScheduleAction | undefined =>
    match(schedule)
      .with({ blockchain: 'stellar' }, ({ agreement }) =>
        stellarMutation.isPending &&
        stellarMutation.variables?.action.type !== 'create' &&
        stellarMutation.variables?.action.agreementId === agreement.id
          ? (stellarMutation.variables.action.type as TScheduleAction)
          : undefined
      )
      .with({ blockchain: P.union('ethereum', 'neox') }, ({ scheduledPayment }) =>
        ethereumMutation.isPending &&
        ethereumMutation.variables?.action.type !== 'create' &&
        ethereumMutation.variables?.action.scheduledPaymentId === scheduledPayment.id
          ? (ethereumMutation.variables.action.type as TScheduleAction)
          : undefined
      )
      .exhaustive()

  const handleAction = async (schedule: TScheduledPaymentsOverviewSchedule, action: TScheduleAction) => {
    // Ethereum schedules are paused and resumed only in Neon, so they don't need a signature
    const needsSignature = schedule.blockchain === 'stellar' || action === 'end'

    if (needsSignature) {
      try {
        await confirmAction({ account: schedule.account })
      } catch {
        return
      }
    }

    match(schedule)
      .with({ blockchain: 'stellar' }, ({ account, agreement, payerType }) =>
        stellarMutation.mutate({
          stellarAccount: account,
          payer: payerType === 'smartWallet' ? 'smartWallet' : 'account',
          action: { type: action, agreementId: agreement.id },
        })
      )
      .with({ blockchain: P.union('ethereum', 'neox') }, ({ account, scheduledPayment }) => {
        if (action === 'execute') return

        ethereumMutation.mutate({
          ethereumAccount: account,
          action: { type: action, scheduledPaymentId: scheduledPayment.id },
        })
      })
      .exhaustive()
  }

  return (
    <div
      ref={scrollRef}
      className="flex min-h-0 w-full grow flex-col gap-y-4 overflow-x-hidden overflow-y-auto py-4 text-sm"
    >
      {!isStellarNetworkSupported && <Banner type="info" message={t('unsupportedNetworkMessage')} />}

      {unsupportedEthereumBlockchains.map(blockchain => (
        <Banner
          key={blockchain}
          type="info"
          message={t('ethereum.unsupportedNetworkMessage', { blockchain: tBlockchain(blockchain) })}
        />
      ))}

      {dueCount > 0 && <Banner type="warning" message={t('duePaymentsMessage', { count: dueCount })} />}

      {isError && <Banner type="error" message={t('agreements.errorMessage')} />}

      {match({ isLoading, hasSchedules: schedules.length > 0 })
        .with({ isLoading: true, hasSchedules: false }, () => <TransactionActivityListSkeleton />)
        .otherwise(() => (
          <>
            <section className="flex w-full flex-col">
              <div className="flex items-center justify-between gap-x-4">
                <h3 className="text-base text-white">{t('agreements.title')}</h3>

                <RefreshAction filters={REFRESH_FILTERS} />
              </div>

              {scheduleGroups.length === 0 ? (
                <EmptyState title={t('agreements.emptyMessage')} />
              ) : (
                <ul className="flex flex-col gap-y-4">
                  {scheduleGroups.map(group => (
                    <DayGroup key={group.key} label={group.label}>
                      {group.items.map(schedule => (
                        <ScheduleItem
                          key={schedule.key}
                          schedule={schedule}
                          pendingAction={getPendingAction(schedule)}
                          isActionDisabled={isMutationPending}
                          onAction={handleAction}
                        />
                      ))}
                    </DayGroup>
                  ))}
                </ul>
              )}
            </section>

            <section className="flex w-full flex-col">
              <h3 className="text-base text-white">{t('history.title')}</h3>

              {match(paymentGroups)
                .with([], () => <EmptyState title={t('history.emptyMessage')} />)
                .with(P.array(), groups => (
                  <ul className="flex flex-col gap-y-4">
                    {groups.map(group => (
                      <DayGroup key={group.key} label={group.label}>
                        {group.items.map(payment => (
                          <PaymentItem key={payment.key} payment={payment} />
                        ))}
                      </DayGroup>
                    ))}
                  </ul>
                ))
                .exhaustive()}
            </section>
          </>
        ))}
    </div>
  )
}

export const ScheduledPaymentsOverview = () => (
  <TransactionActivityListProvider>
    <Content />
  </TransactionActivityListProvider>
)
