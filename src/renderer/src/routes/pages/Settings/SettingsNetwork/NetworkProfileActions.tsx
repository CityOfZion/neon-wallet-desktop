import { useTranslation } from 'react-i18next'

import { ActionPopover } from '@renderer/components/ActionPopover'
import { IconButton } from '@renderer/components/IconButton'
import { Tooltip } from '@renderer/components/Tooltip'

import { NetworkHelper } from '@renderer/helpers/NetworkHelper'
import { TestHelper } from '@renderer/helpers/TestHelper'

import { useModalNavigate } from '@renderer/hooks/useModalRouter'
import { useSelectedNetworkProfileSelector } from '@renderer/hooks/useSettingsSelector'

import MdAdd from '@renderer/assets/images/md-add.svg?react'
import TbDotsVertical from '@renderer/assets/images/tb-dots-vertical.svg?react'
import TbPencil from '@renderer/assets/images/tb-pencil.svg?react'

export const NetworkProfileActions = () => {
  const { t } = useTranslation('pages', { keyPrefix: 'settings.settingsNetwork' })
  const { modalNavigateWrapper } = useModalNavigate()
  const { selectedNetworkProfile } = useSelectedNetworkProfileSelector()

  const isDefaultSelected = selectedNetworkProfile.id === NetworkHelper.defaultNetworkProfileId

  return (
    <ActionPopover.Root>
      <Tooltip title={t('actionsButtonLabel')}>
        <ActionPopover.Trigger asChild>
          <IconButton
            aria-label={t('actionsButtonLabel')}
            icon={<TbDotsVertical aria-hidden />}
            size="md"
            compacted
            {...TestHelper.buildTestObject('network-profile-actions-button')}
          />
        </ActionPopover.Trigger>
      </Tooltip>

      <ActionPopover.Content className="w-38 max-w-38 min-w-38" sideOffset={-10}>
        <ActionPopover.Item
          label={t('createProfileButtonLabel')}
          leftIcon={<MdAdd aria-hidden />}
          onClick={modalNavigateWrapper('add-network-profile')}
          {...TestHelper.buildTestObject('network-profile-actions-create')}
        />

        {!isDefaultSelected && (
          <ActionPopover.Item
            label={t('editProfileButtonLabel')}
            iconsOnEdge={false}
            leftIcon={<TbPencil aria-hidden />}
            onClick={modalNavigateWrapper('add-network-profile', { state: { profile: selectedNetworkProfile } })}
            {...TestHelper.buildTestObject('network-profile-actions-edit')}
          />
        )}
      </ActionPopover.Content>
    </ActionPopover.Root>
  )
}
