import { useId } from 'react'

import { useTranslation } from 'react-i18next'

import { RadioGroup } from '@renderer/components/RadioGroup'
import { SkinCard } from '@renderer/components/SkinCard'

import { SkinHelper } from '@renderer/helpers/SkinHelper'

import { useIsHardwareWalletSelector } from '@renderer/hooks/useAccountSelector'
import { useUnlockedSkinIdsSelector } from '@renderer/hooks/useUtilitySelector'
import { useWalletByIdSelector } from '@renderer/hooks/useWalletSelector'

import { TAccount, TSkin } from '@shared/types/store'

type TProps = {
  label: string
  selectedSkin: TSkin
  onSelectSkin: (skin: TSkin) => void
  account?: TAccount
}

export const SkinSelector = ({ label, selectedSkin, account, onSelectSkin }: TProps) => {
  const { t } = useTranslation('modals', { keyPrefix: 'persistAccount.skinSelector' })
  const { unlockedSkinIds } = useUnlockedSkinIdsSelector()
  const { walletById } = useWalletByIdSelector(account?.idWallet)
  const { isHardwareWallet } = useIsHardwareWalletSelector(walletById)
  const id = useId()

  const isWatchAccount = account?.type === 'watch' && !isHardwareWallet

  const radioGroupItemProps = {
    withSeparator: false,
    className: 'mx-auto size-fit',
    contentClassName: 'p-0 hover:bg-transparent focus:bg-transparent active:bg-transparent',
  }

  const handleValueChange = (id: string) => {
    onSelectSkin({ id, type: SkinHelper.isColorSkin(id) ? 'color' : 'local' })
  }

  return (
    <div className="mt-4 flex flex-col gap-y-2">
      <label htmlFor={id} className="text-xs font-bold text-gray-300 uppercase">
        {label}
      </label>

      <RadioGroup.Group
        id={id}
        value={selectedSkin.id}
        className="grid grid-cols-4 gap-4"
        onValueChange={handleValueChange}
      >
        {Array.from(SkinHelper.accountColorSkins.values()).map(skin => (
          <RadioGroup.Item
            key={skin.id}
            aria-label={t(`names.${skin.id}`, { defaultValue: skin.color })}
            value={skin.id}
            {...radioGroupItemProps}
          >
            <SkinCard showCheck={selectedSkin.id === skin.id} color={skin.color} />
          </RadioGroup.Item>
        ))}

        {!isWatchAccount &&
          unlockedSkinIds.map(skinId => (
            <RadioGroup.Item
              key={skinId}
              aria-label={t(`names.${skinId}`, { defaultValue: skinId })}
              value={skinId}
              {...radioGroupItemProps}
            >
              <SkinCard
                showCheck={selectedSkin.id === skinId}
                component={SkinHelper.localSkins.get(skinId)?.component}
              />
            </RadioGroup.Item>
          ))}
      </RadioGroup.Group>
    </div>
  )
}
