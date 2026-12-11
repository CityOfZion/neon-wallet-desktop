import { useTranslation } from 'react-i18next'

import { Button } from '@renderer/components/Button'
import { Details } from '@renderer/components/Details'

import { useModalNavigate } from '@renderer/hooks/useModalRouter'

import TbList from '@renderer/assets/images/tb-list.svg?react'
import TbReceipt from '@renderer/assets/images/tb-receipt.svg?react'

type TProps = {
  receiverAddress: string
  amount: string
  schedule: string
  transactionHash: string
  onViewSchedules: () => void
}

export const StellarScheduledPaymentsSuccessModalContent = ({
  receiverAddress,
  amount,
  schedule,
  transactionHash,
  onViewSchedules,
}: TProps) => {
  const { t } = useTranslation('pages', { keyPrefix: 'stellarScheduledPayments.form.success' })
  const { modalNavigate } = useModalNavigate()

  return (
    <div className="mt-6 flex min-h-0 w-full grow flex-col items-center justify-between gap-8">
      <Details.Root className="min-h-0 grow">
        <Details.Header leftElement={<TbReceipt aria-hidden />}>{t('detailsTitle')}</Details.Header>

        <Details.HeaderSeparator />

        <Details.Body>
          <Details.Item label={t('receiverLabel')} copyable={receiverAddress}>
            {receiverAddress}
          </Details.Item>

          <Details.Item label={t('amountLabel')}>{amount}</Details.Item>

          <Details.Item label={t('scheduleLabel')}>{schedule}</Details.Item>

          <Details.Item label={t('transactionHashLabel')} copyable={transactionHash}>
            {transactionHash}
          </Details.Item>
        </Details.Body>
      </Details.Root>

      <Button
        className="w-full max-w-62.5"
        label={t('viewSchedulesButtonLabel')}
        rightIcon={<TbList aria-hidden />}
        iconsOnEdge={false}
        onClick={() => {
          modalNavigate(-1)
          onViewSchedules()
        }}
      />
    </div>
  )
}
