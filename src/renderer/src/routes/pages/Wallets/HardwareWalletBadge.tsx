import { useTranslation } from 'react-i18next'

import { StyleHelper } from '@renderer/helpers/StyleHelper'

import {
  useIsDisconnectedHardwareWalletAccountSelector,
  useIsHardwareWalletSelector,
} from '@renderer/hooks/useAccountSelector'
import { useSelectedAccountSelector, useSelectedWalletSelector } from '@renderer/hooks/useSettingsSelector'

export const HardwareWalletBadge = () => {
  const { t } = useTranslation('components', { keyPrefix: 'hardwareWalletBadge' })
  const { selectedWallet } = useSelectedWalletSelector()
  const { selectedAccount } = useSelectedAccountSelector()
  const { isHardwareWallet } = useIsHardwareWalletSelector(selectedWallet)
  const { isDisconnectedHardwareWalletAccount } = useIsDisconnectedHardwareWalletAccountSelector(selectedAccount)

  if (!isHardwareWallet) return null

  return (
    <p
      role="status"
      className={StyleHelper.mergeStyles('rounded-full border px-4 py-1.5 text-xs whitespace-nowrap', {
        'border-blue/30 text-blue': !isDisconnectedHardwareWalletAccount,
        'border-yellow/30 text-yellow': isDisconnectedHardwareWalletAccount,
      })}
    >
      {isDisconnectedHardwareWalletAccount ? t('disconnectedLabel') : t('connectedLabel')}
    </p>
  )
}
