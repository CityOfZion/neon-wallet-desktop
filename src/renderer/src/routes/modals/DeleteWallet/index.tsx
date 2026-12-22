import { useTranslation } from 'react-i18next'

import { Banner } from '@renderer/components/Banner'
import { Button } from '@renderer/components/Button'
import { Separator } from '@renderer/components/Separator'

import { StringHelper } from '@renderer/helpers/StringHelper'
import { ToastHelper } from '@renderer/helpers/ToastHelper'

import { useCheckIsConnectedHardwareWallet } from '@renderer/hooks/useAccountSelector'
import { useModalNavigate, useModalState } from '@renderer/hooks/useModalRouter'
import { usePressOnce } from '@renderer/hooks/usePressOnce'
import { useDeleteWallet } from '@renderer/hooks/useWalletActions'
import { useWalletsSelector } from '@renderer/hooks/useWalletSelector'

import { SideModalLayout } from '@renderer/layouts/SideModal'

import TbPencil from '@renderer/assets/images/tb-pencil.svg?react'
import TbTrash from '@renderer/assets/images/tb-trash.svg?react'

import type { TModalState } from '@shared/types/modal'

const DeleteWalletModal = () => {
  const { wallet } = useModalState<TModalState<'delete-wallet'>>()
  const { t } = useTranslation('modals', { keyPrefix: 'deleteWallet' })
  const { wallets } = useWalletsSelector()
  const { modalNavigateWrapper, modalErase } = useModalNavigate()
  const { deleteWallet } = useDeleteWallet()
  const { checkIsConnectedHardwareWallet } = useCheckIsConnectedHardwareWallet()

  const [isDeleting, startDelete] = usePressOnce(async () => {
    const isLastWallet = wallets.length === 1 && wallets[0].id === wallet.id

    if (isLastWallet) {
      ToastHelper.error({ message: t('deleteLastWalletError') })
    } else {
      const hasOtherConnectedHardwareWallet = wallets.some(
        otherWallet => otherWallet.id !== wallet.id && checkIsConnectedHardwareWallet(otherWallet)
      )

      if (checkIsConnectedHardwareWallet(wallet) && !hasOtherConnectedHardwareWallet) {
        await window.api.sendAsync('hardwareWallet:disconnect')
      }

      await deleteWallet(wallet)
    }

    modalErase()
  })

  return (
    <SideModalLayout
      heading={t('title')}
      headingIcon={<TbPencil aria-hidden className="text-neon" />}
      size="md"
      withBack={!isDeleting}
      withErase={!isDeleting}
      eraseOnEsc={!isDeleting}
      eraseOnClickOutside={!isDeleting}
    >
      <div className="flex h-full w-full flex-col items-center justify-between rounded-sm bg-gray-800 px-4 text-xs">
        <div className="flex flex-col items-center">
          <div className="bg-asphalt flex h-36 w-36 items-center justify-center rounded-full">
            <TbTrash aria-hidden className="text-pink h-20 w-20" />
          </div>
          <p className="pt-7 text-lg text-white">{t('deleteWallet')}</p>

          <div className="mt-3 flex min-h-8 w-full items-center justify-center rounded-sm bg-gray-300/15 px-3">
            <p className="p-2 text-center text-xs">{StringHelper.truncateMiddle(wallet.name, 45)}</p>
          </div>

          <span className="px-2 pt-4 text-center text-xs text-gray-100">{t('subtitle')}</span>
        </div>
        <div className="flex w-full flex-col items-center">
          <Banner message={t('alert')} type="error" className="mb-7" />
          <Separator />
          <span className="py-6 text-xs">{t('warning')}</span>
          <div className="flex w-full gap-2.5 px-6">
            <Button
              label={t('cancel')}
              variant="contained"
              colorSchema="gray"
              className="w-full"
              flat
              disabled={isDeleting}
              onClick={modalNavigateWrapper(-1)}
            />

            <Button
              label={t('delete')}
              variant="outlined"
              colorSchema="error"
              className="w-full"
              flat
              loading={isDeleting}
              iconsOnEdge={false}
              leftIcon={<TbTrash aria-hidden />}
              onClick={startDelete}
            />
          </div>
        </div>
      </div>
    </SideModalLayout>
  )
}

export default DeleteWalletModal
