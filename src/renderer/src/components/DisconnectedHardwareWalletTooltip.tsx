import { ComponentProps } from 'react'

import { useTranslation } from 'react-i18next'

import { useIsDisconnectedHardwareWalletAccountSelector } from '@renderer/hooks/useAccountSelector'

import type { TAccount } from '@shared/types/store'

import { Tooltip } from './Tooltip'

type TProps = Omit<ComponentProps<typeof Tooltip>, 'title' | 'variant'> & { account: TAccount }

export const DisconnectedHardwareWalletTooltip = ({ account, ...props }: TProps) => {
  const { t } = useTranslation('components', { keyPrefix: 'disconnectedHardwareWalletTooltip' })
  const { isDisconnectedHardwareWalletAccount } = useIsDisconnectedHardwareWalletAccountSelector(account)

  return (
    <Tooltip
      title={isDisconnectedHardwareWalletAccount ? t('connectYourHardwareWalletLabel') : ''}
      variant="black"
      {...props}
    />
  )
}
