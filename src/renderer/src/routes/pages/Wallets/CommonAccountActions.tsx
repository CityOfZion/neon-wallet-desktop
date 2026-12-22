import { ComponentProps, Fragment } from 'react'

import { SwapHelper } from '@cityofzion/bs-multichain'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import { Button } from '@renderer/components/Button'
import { DisconnectedHardwareWalletTooltip } from '@renderer/components/DisconnectedHardwareWalletTooltip'

import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { StyleHelper } from '@renderer/helpers/StyleHelper'

import {
  useIsDisconnectedHardwareWalletAccountSelector,
  useIsHardwareWalletSelector,
} from '@renderer/hooks/useAccountSelector'
import { useSelectedNetworkSelector } from '@renderer/hooks/useSettingsSelector'
import { useWalletByIdSelector } from '@renderer/hooks/useWalletSelector'

import TbReplace from '@renderer/assets/images/tb-replace.svg?react'
import TbShoppingBag from '@renderer/assets/images/tb-shopping-bag.svg?react'
import TbStepInto from '@renderer/assets/images/tb-step-into.svg?react'
import TbStepOut from '@renderer/assets/images/tb-step-out.svg?react'

import { TAccount } from '@shared/types/store'

type TProps = {
  account: TAccount
} & ComponentProps<'div'>

export const CommonAccountActions = ({ account, children, className, ...props }: TProps) => {
  const navigate = useNavigate()
  const { t } = useTranslation('common', { keyPrefix: 'general' })
  const { network } = useSelectedNetworkSelector(account.blockchain)
  const { walletById } = useWalletByIdSelector(account.idWallet)
  const { isHardwareWallet } = useIsHardwareWalletSelector(walletById)
  const { isDisconnectedHardwareWalletAccount } = useIsDisconnectedHardwareWalletAccountSelector(account)

  const isSwapAvailable =
    !!network && SwapHelper.isBlockchainSupported(account.blockchain, BlockchainServiceHelper.bsAggregator)

  const isWatchAccount = account.type === 'watch' && !isHardwareWallet

  if (isWatchAccount && !children) {
    return null
  }

  return (
    <div className={StyleHelper.mergeStyles('flex gap-x-2', className)} {...props}>
      {children}

      {!isWatchAccount && (
        <Fragment>
          <Button
            label={t('buyAndSellTokens')}
            className="h-9 w-fit"
            variant="text"
            colorSchema="neon"
            flat
            clickableProps={{ className: 'text-xs' }}
            leftIcon={<TbShoppingBag aria-hidden />}
            onClick={() => navigate('/buy-and-sell-tokens', { state: { account } })}
          />

          {isSwapAvailable && (
            <DisconnectedHardwareWalletTooltip account={account}>
              <Button
                label={t('swap')}
                className="h-9 w-fit"
                variant="text"
                flat
                colorSchema="neon"
                disabled={isDisconnectedHardwareWalletAccount}
                clickableProps={{ className: 'text-xs' }}
                leftIcon={<TbReplace aria-hidden />}
                onClick={() => navigate('/swap', { state: { account } })}
              />
            </DisconnectedHardwareWalletTooltip>
          )}

          <Button
            label={t('receive')}
            className="h-9 w-fit"
            variant="text"
            colorSchema="neon"
            flat
            clickableProps={{ className: 'text-xs' }}
            leftIcon={<TbStepInto aria-hidden />}
            onClick={() => navigate('/receive', { state: { account } })}
          />

          <Button
            label={t('send')}
            className="h-9 w-fit"
            variant="text"
            colorSchema="neon"
            flat
            clickableProps={{ className: 'text-xs' }}
            leftIcon={<TbStepOut aria-hidden />}
            onClick={() => navigate('/send', { state: { account } })}
          />
        </Fragment>
      )}
    </div>
  )
}
