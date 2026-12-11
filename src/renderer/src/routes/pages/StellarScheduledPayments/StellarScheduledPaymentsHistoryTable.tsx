import type { TBSToken } from '@cityofzion/blockchain-service'
import { useTranslation } from 'react-i18next'
import { match, P } from 'ts-pattern'

import { Loader } from '@renderer/components/Loader'
import { Table } from '@renderer/components/Table'
import { Tooltip } from '@renderer/components/Tooltip'

import { DateHelper } from '@renderer/helpers/DateHelper'
import { StellarScheduledPaymentsHelper } from '@renderer/helpers/StellarScheduledPaymentsHelper'
import { StringHelper } from '@renderer/helpers/StringHelper'
import { TestHelper } from '@renderer/helpers/TestHelper'

import { useLanguageSelector } from '@renderer/hooks/useSettingsSelector'

import type { TStellarScheduledPaymentsPaymentRecord } from '@shared/types/helpers'

import { StellarScheduledPaymentsSection } from './StellarScheduledPaymentsSection'

type TProps = {
  records?: TStellarScheduledPaymentsPaymentRecord[]
  isLoading: boolean
  isError: boolean
  tokenByContractId: Map<string, TBSToken>
}

export const StellarScheduledPaymentsHistoryTable = ({ records, isLoading, isError, tokenByContractId }: TProps) => {
  const { t } = useTranslation('pages', { keyPrefix: 'stellarScheduledPayments.history' })
  const { language } = useLanguageSelector()

  return (
    <StellarScheduledPaymentsSection title={t('title')}>
      {match({ isLoading, isError, records })
        .with({ isLoading: true }, () => <Loader containerClassName="py-6" />)
        .with({ isError: true }, () => <p className="py-6 text-center text-sm text-gray-100">{t('errorMessage')}</p>)
        .with({ records: P.when(value => !value?.length) }, () => (
          <p className="py-6 text-center text-sm text-gray-100">{t('emptyMessage')}</p>
        ))
        .otherwise(() => (
          <Table.Root {...TestHelper.buildTestObject('stellar-scheduled-payments-history-table')}>
            <Table.Header>
              <Table.HeaderRow>
                <Table.Head>{t('dateColumn')}</Table.Head>
                <Table.Head>{t('receiverColumn')}</Table.Head>
                <Table.Head>{t('amountColumn')}</Table.Head>
                <Table.Head>{t('scheduleColumn')}</Table.Head>
              </Table.HeaderRow>
            </Table.Header>

            <Table.Body>
              {records!.map((record, index) => {
                const symbol =
                  tokenByContractId.get(record.tokenContractId)?.symbol ||
                  StringHelper.truncateMiddle(record.tokenContractId, 10)

                return (
                  <Table.BodyRow key={`${record.agreementId}-${record.timestamp}-${index}`} hoverable={false}>
                    <Table.Cell>
                      {DateHelper.formatLocalized(new Date(record.timestamp * 1000), { format: 'Pp', language })}
                    </Table.Cell>

                    <Table.Cell>
                      <Tooltip title={record.receiver} variant="black" delayDuration={0}>
                        <span>{StringHelper.truncateMiddle(record.receiver, 16)}</span>
                      </Tooltip>
                    </Table.Cell>

                    <Table.Cell>
                      {StellarScheduledPaymentsHelper.formatRawAmount(record.amount)} {symbol}
                    </Table.Cell>

                    <Table.Cell>{t('scheduleValue', { id: record.agreementId })}</Table.Cell>
                  </Table.BodyRow>
                )
              })}
            </Table.Body>
          </Table.Root>
        ))}
    </StellarScheduledPaymentsSection>
  )
}
