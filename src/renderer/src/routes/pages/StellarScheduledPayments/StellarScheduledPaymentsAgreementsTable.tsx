import type { TBSToken } from '@cityofzion/blockchain-service'
import type { TBSStellarName } from '@cityofzion/bs-stellar'
import { useTranslation } from 'react-i18next'
import { match, P } from 'ts-pattern'

import { Button } from '@renderer/components/Button'
import { Loader } from '@renderer/components/Loader'
import { Table } from '@renderer/components/Table'
import { Tooltip } from '@renderer/components/Tooltip'

import { DateHelper } from '@renderer/helpers/DateHelper'
import { StellarScheduledPaymentsHelper } from '@renderer/helpers/StellarScheduledPaymentsHelper'
import { StringHelper } from '@renderer/helpers/StringHelper'
import { StyleHelper } from '@renderer/helpers/StyleHelper'
import { TestHelper } from '@renderer/helpers/TestHelper'

import { useConfirmAction } from '@renderer/hooks/useConfirmAction'
import { useLanguageSelector } from '@renderer/hooks/useSettingsSelector'
import { useStellarScheduledPaymentsMutation } from '@renderer/hooks/useStellarScheduledPayments'

import type { TStellarScheduledPaymentsAgreement, TStellarScheduledPaymentsHelperAction } from '@shared/types/helpers'
import type { TStellarScheduledPaymentsPayer } from '@shared/types/hooks'
import type { TAccount } from '@shared/types/store'

import { StellarScheduledPaymentsSection } from './StellarScheduledPaymentsSection'

type TAgreementDisplayStatus = 'active' | 'due' | 'processing' | 'paused' | 'ended' | 'completed'

type TProps = {
  stellarAccount: TAccount<TBSStellarName>
  payer: TStellarScheduledPaymentsPayer
  // Due payments are executed by the Smart Wallet executor, so they aren't offered to be paid right away
  isAutomatic: boolean
  agreements?: TStellarScheduledPaymentsAgreement[]
  isLoading: boolean
  isError: boolean
  nowInSeconds: number
  tokenByContractId: Map<string, TBSToken>
}

const statusClassNameByDisplayStatus: Record<TAgreementDisplayStatus, string> = {
  active: 'text-neon',
  due: 'text-yellow',
  processing: 'text-neon',
  paused: 'text-gray-100',
  ended: 'text-gray-300',
  completed: 'text-gray-300',
}

export const StellarScheduledPaymentsAgreementsTable = ({
  stellarAccount,
  payer,
  isAutomatic,
  agreements,
  isLoading,
  isError,
  nowInSeconds,
  tokenByContractId,
}: TProps) => {
  const { t } = useTranslation('pages', { keyPrefix: 'stellarScheduledPayments.agreements' })
  const { language } = useLanguageSelector()
  const { confirmAction } = useConfirmAction()
  const mutation = useStellarScheduledPaymentsMutation()

  const isWatchAccount = stellarAccount.type === 'watch'

  const getDisplayStatus = (agreement: TStellarScheduledPaymentsAgreement): TAgreementDisplayStatus =>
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

  const formatAmount = (agreement: TStellarScheduledPaymentsAgreement) => {
    const symbol =
      tokenByContractId.get(agreement.tokenContractId)?.symbol ||
      StringHelper.truncateMiddle(agreement.tokenContractId, 10)
    const amount = `${StellarScheduledPaymentsHelper.formatRawAmount(agreement.flatAmount)} ${symbol}`
    const percentage = agreement.percentBps / 100

    return match(agreement.contractType)
      .with('Flat', () => amount)
      .with('Royalties', () => t('royaltiesAmount', { percentage }))
      .with('Mix', () => t('mixAmount', { amount, percentage }))
      .exhaustive()
  }

  const formatNextPayment = (agreement: TStellarScheduledPaymentsAgreement) => {
    const nextPaymentTimestamp = StellarScheduledPaymentsHelper.getNextPaymentTimestamp(agreement)

    if (nextPaymentTimestamp === undefined || agreement.status === 'Ended') return '-'

    return DateHelper.formatLocalized(new Date(nextPaymentTimestamp * 1000), { format: 'Pp', language })
  }

  const isActionPending = (agreement: TStellarScheduledPaymentsAgreement) =>
    mutation.isPending &&
    match(mutation.variables?.action)
      .with({ agreementId: P.string }, ({ agreementId }) => agreementId === agreement.id)
      .otherwise(() => false)

  const handleAction = async (action: TStellarScheduledPaymentsHelperAction) => {
    try {
      await confirmAction({ account: stellarAccount })
    } catch {
      return
    }

    mutation.mutate({ stellarAccount, action, payer })
  }

  return (
    <StellarScheduledPaymentsSection title={t('title')}>
      {match({ isLoading, isError, agreements })
        .with({ isLoading: true }, () => <Loader containerClassName="py-6" />)
        .with({ isError: true }, () => <p className="py-6 text-center text-sm text-gray-100">{t('errorMessage')}</p>)
        .with({ agreements: P.when(value => !value?.length) }, () => (
          <p className="py-6 text-center text-sm text-gray-100">{t('emptyMessage')}</p>
        ))
        .otherwise(() => (
          <Table.Root {...TestHelper.buildTestObject('stellar-scheduled-payments-agreements-table')}>
            <Table.Header>
              <Table.HeaderRow>
                <Table.Head>{t('receiverColumn')}</Table.Head>
                <Table.Head>{t('amountColumn')}</Table.Head>
                <Table.Head>{t('nextPaymentColumn')}</Table.Head>
                <Table.Head>{t('progressColumn')}</Table.Head>
                <Table.Head>{t('statusColumn')}</Table.Head>
                <Table.Head className="text-right">{t('actionsColumn')}</Table.Head>
              </Table.HeaderRow>
            </Table.Header>

            <Table.Body>
              {agreements!.map(agreement => {
                const displayStatus = getDisplayStatus(agreement)
                const isPending = isActionPending(agreement)
                const isFlat = agreement.contractType === 'Flat'
                const isDisabled = isWatchAccount || mutation.isPending

                return (
                  <Table.BodyRow key={agreement.id} hoverable={false}>
                    <Table.Cell>
                      <Tooltip title={agreement.receiver} variant="black" delayDuration={0}>
                        <span>{StringHelper.truncateMiddle(agreement.receiver, 16)}</span>
                      </Tooltip>
                    </Table.Cell>

                    <Table.Cell>{formatAmount(agreement)}</Table.Cell>

                    <Table.Cell>{formatNextPayment(agreement)}</Table.Cell>

                    <Table.Cell>
                      {t('progressValue', {
                        paid: agreement.nextPaymentIndex,
                        total: agreement.paymentTimestamps.length,
                      })}
                    </Table.Cell>

                    <Table.Cell className={StyleHelper.mergeStyles(statusClassNameByDisplayStatus[displayStatus])}>
                      {t(`statuses.${displayStatus}`)}
                    </Table.Cell>

                    <Table.Cell>
                      <div className="flex items-center justify-end gap-x-1">
                        {displayStatus === 'due' && (
                          <Tooltip
                            title={isFlat ? '' : t('unsupportedTypeTooltip')}
                            variant="black"
                            delayDuration={0}
                            contentProps={{ className: 'max-w-48' }}
                          >
                            <div>
                              <Button
                                label={t('payButtonLabel')}
                                type="button"
                                variant="text-slim"
                                textClassName="text-xs"
                                loading={isPending && mutation.variables?.action.type === 'execute'}
                                disabled={isDisabled || !isFlat}
                                onClick={() => handleAction({ type: 'execute', agreementId: agreement.id })}
                                {...TestHelper.buildTestObject('stellar-scheduled-payments-pay-button', agreement.id)}
                              />
                            </div>
                          </Tooltip>
                        )}

                        {(displayStatus === 'active' || displayStatus === 'due' || displayStatus === 'processing') && (
                          <Button
                            label={t('pauseButtonLabel')}
                            type="button"
                            variant="text-slim"
                            colorSchema="gray"
                            textClassName="text-xs"
                            loading={isPending && mutation.variables?.action.type === 'pause'}
                            disabled={isDisabled}
                            onClick={() => handleAction({ type: 'pause', agreementId: agreement.id })}
                          />
                        )}

                        {displayStatus === 'paused' && (
                          <Button
                            label={t('resumeButtonLabel')}
                            type="button"
                            variant="text-slim"
                            textClassName="text-xs"
                            loading={isPending && mutation.variables?.action.type === 'resume'}
                            disabled={isDisabled}
                            onClick={() => handleAction({ type: 'resume', agreementId: agreement.id })}
                          />
                        )}

                        {displayStatus !== 'ended' && displayStatus !== 'completed' && (
                          <Button
                            label={t('endButtonLabel')}
                            type="button"
                            variant="text-slim"
                            colorSchema="error"
                            textClassName="text-xs"
                            loading={isPending && mutation.variables?.action.type === 'end'}
                            disabled={isDisabled}
                            onClick={() => handleAction({ type: 'end', agreementId: agreement.id })}
                          />
                        )}
                      </div>
                    </Table.Cell>
                  </Table.BodyRow>
                )
              })}
            </Table.Body>
          </Table.Root>
        ))}
    </StellarScheduledPaymentsSection>
  )
}
