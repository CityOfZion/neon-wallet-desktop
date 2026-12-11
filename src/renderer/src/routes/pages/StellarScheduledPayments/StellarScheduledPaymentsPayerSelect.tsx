import { useTranslation } from 'react-i18next'

import { ActionStep } from '@renderer/components/ActionStep'
import { Select } from '@renderer/components/Select'

import MdOutlineAutoAwesome from '@renderer/assets/images/md-outline-auto-awesome.svg?react'

import type { TStellarScheduledPaymentsPayer } from '@shared/types/hooks'

type TProps = {
  value: TStellarScheduledPaymentsPayer
  disabled?: boolean
  onChange: (payer: TStellarScheduledPaymentsPayer) => void
}

const PAYERS: TStellarScheduledPaymentsPayer[] = ['smartWallet', 'account']

export const StellarScheduledPaymentsPayerSelect = ({ value, disabled, onChange }: TProps) => {
  const { t } = useTranslation('pages', { keyPrefix: 'stellarScheduledPayments.payer' })

  return (
    <ActionStep
      className="mt-2 rounded-sm bg-gray-700/60 px-4"
      title={t('label')}
      leftIcon={<MdOutlineAutoAwesome aria-hidden />}
    >
      <Select.Root
        value={value}
        disabled={disabled}
        onValueChange={payer => onChange(payer as TStellarScheduledPaymentsPayer)}
      >
        <Select.Trigger aria-label={t('label')} data-test-id="stellar-scheduled-payments-payer-select">
          <Select.Value />

          <Select.Icon className="text-neon" />
        </Select.Trigger>

        <Select.Content>
          {PAYERS.map(payer => (
            <Select.Item key={payer} value={payer}>
              <Select.ItemText>{t(`options.${payer}`)}</Select.ItemText>

              <Select.ItemIndicator />
            </Select.Item>
          ))}
        </Select.Content>
      </Select.Root>
    </ActionStep>
  )
}
