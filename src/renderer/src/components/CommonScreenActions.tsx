import { ComponentProps, Fragment } from 'react'

import { useTranslation } from 'react-i18next'

import { ConstantsHelper } from '@renderer/helpers/ConstantsHelper'
import { CrispHelper } from '@renderer/helpers/CrispHelper'
import { StyleHelper } from '@renderer/helpers/StyleHelper'
import { TestHelper } from '@renderer/helpers/TestHelper'

import { useHasNewNotificationsSelector, useLoginSessionSelector } from '@renderer/hooks/useAuthSelector'
import { useModalNavigate } from '@renderer/hooks/useModalRouter'

import MdMoreVert from '@renderer/assets/images/md-more-vert.svg?react'
import TbBell from '@renderer/assets/images/tb-bell.svg?react'
import TbBrandDiscord from '@renderer/assets/images/tb-brand-discord.svg?react'
import TbDeviceUsb from '@renderer/assets/images/tb-device-usb.svg?react'
import TbFileImport from '@renderer/assets/images/tb-file-import.svg?react'
import TbHelp from '@renderer/assets/images/tb-help.svg?react'
import TbMessage from '@renderer/assets/images/tb-message.svg?react'
import TbPlus from '@renderer/assets/images/tb-plus.svg?react'
import TbSearch from '@renderer/assets/images/tb-search.svg?react'

import { ActionPopover } from './ActionPopover'
import { Button } from './Button'
import { IconButton } from './IconButton'
import { Separator } from './Separator'

type TProps = ComponentProps<'div'>

export const CommonScreenActions = ({ children, className, ...props }: TProps) => {
  const { t } = useTranslation('components', { keyPrefix: 'commonScreenActions' })
  const { modalNavigateWrapper } = useModalNavigate()
  const { hasNewNotifications } = useHasNewNotificationsSelector()
  const { loginSession } = useLoginSessionSelector()

  const isPasswordLogin = loginSession?.type === 'password'

  return (
    <div className={StyleHelper.mergeStyles('flex h-full gap-x-2', className)} {...props}>
      <Button
        label={t('searchButtonLabel')}
        variant="card"
        colorSchema="neon"
        className="my-auto h-fit min-w-36"
        iconsOnEdge={false}
        leftIcon={<TbSearch aria-hidden />}
        onClick={modalNavigateWrapper('search')}
        {...TestHelper.buildTestObject('search-button')}
      />

      <div className="flex h-full">
        <IconButton
          text={t('notificationButtonLabel')}
          size="md"
          fullHeight
          className="min-w-16"
          icon={
            <div className="min-size-6 max-size-6 relative size-6">
              <TbBell className="min-size-6 max-size-6 size-6" aria-hidden />

              {hasNewNotifications && (
                <div
                  aria-label={t('unreadNotificationsIconLabel')}
                  className="border-asphalt bg-pink max-size-1 min-size-1 absolute top-0.5 right-0.5 box-content size-1 rounded-full border-2"
                />
              )}
            </div>
          }
          onClick={modalNavigateWrapper('notifications')}
        />

        <ActionPopover.Root>
          <ActionPopover.Trigger asChild>
            <IconButton
              text={t('helpButtonLabel')}
              className="hover:bg-yellow/15 hover:enabled:bg-yellow/15 aria-expanded:bg-yellow/15 aria-expanded:hover:bg-yellow/15 aria-selected:bg-yellow/15 aria-selected:hover:bg-yellow/15 min-w-16"
              colorSchema="yellow"
              size="md"
              fullHeight
              icon={<TbHelp aria-hidden="true" />}
              {...TestHelper.buildTestObject('help-button')}
            />
          </ActionPopover.Trigger>

          <ActionPopover.Content
            side="bottom"
            color="yellow"
            sideOffset={-10}
            className="w-40 max-w-40 min-w-40"
            contentClassName="bg-gray-900/50 backdrop-blur-md"
            {...TestHelper.buildTestObject('help-content')}
          >
            <ActionPopover.Item
              label={t('liveSupportButtonLabel')}
              colorSchema="white"
              iconsOnEdge={false}
              actionPopoverItemType="button"
              leftIcon={<TbMessage aria-hidden="true" className="text-yellow" />}
              onClick={CrispHelper.open}
              {...TestHelper.buildTestObject('help-live-support')}
            />

            <ActionPopover.Item
              label={t('discordLinkLabel')}
              to={ConstantsHelper.cozDiscordUrl}
              target="_blank"
              colorSchema="white"
              iconsOnEdge={false}
              actionPopoverItemType="link"
              leftIcon={<TbBrandDiscord aria-hidden="true" className="text-yellow" />}
              {...TestHelper.buildTestObject('help-discord')}
            />
          </ActionPopover.Content>
        </ActionPopover.Root>

        <Separator type="vertical" />

        <ActionPopover.Root>
          <ActionPopover.Trigger asChild>
            <IconButton
              icon={<MdMoreVert aria-hidden />}
              text={t('toolsButtonLabel')}
              size="md"
              fullHeight
              className="w-16"
              {...TestHelper.buildTestObject('more-button')}
            />
          </ActionPopover.Trigger>

          <ActionPopover.Content className="w-36 max-w-36 min-w-36 pr-2" side="bottom" sideOffset={-10} align="end">
            {children}

            {isPasswordLogin && (
              <Fragment>
                <ActionPopover.Item
                  label={t('newWalletButtonLabel')}
                  colorSchema="white"
                  actionPopoverItemType="button"
                  leftIcon={<TbPlus aria-hidden className="text-neon" />}
                  onClick={modalNavigateWrapper('create-wallet-step-1')}
                  {...TestHelper.buildTestObject('new-wallet-button')}
                />

                <ActionPopover.Separator />

                <ActionPopover.Item
                  label={t('importButtonLabel')}
                  colorSchema="white"
                  actionPopoverItemType="button"
                  leftIcon={<TbFileImport aria-hidden className="text-neon" />}
                  onClick={modalNavigateWrapper('import')}
                />

                <ActionPopover.Separator />
              </Fragment>
            )}

            <ActionPopover.Item
              label={t('connectButtonLabel')}
              colorSchema="white"
              actionPopoverItemType="button"
              leftIcon={<TbDeviceUsb aria-hidden className="text-neon rotate-45" />}
              onClick={modalNavigateWrapper('connect-hardware-wallet')}
              {...TestHelper.buildTestObject('connect-hardware-wallet-button')}
            />
          </ActionPopover.Content>
        </ActionPopover.Root>
      </div>
    </div>
  )
}
