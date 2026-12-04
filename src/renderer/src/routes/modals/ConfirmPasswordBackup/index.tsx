import { useTranslation } from 'react-i18next'

import { AlertErrorBanner } from '@renderer/components/AlertErrorBanner'
import { Banner } from '@renderer/components/Banner'
import { Button } from '@renderer/components/Button'
import { ButtonDownloadPasswordQRCode } from '@renderer/components/ButtonDownloadPasswordQRCode'
import { Input } from '@renderer/components/Input'
import { Separator } from '@renderer/components/Separator'

import { AnalyticsHelper } from '@renderer/helpers/AnalyticsHelper'
import { PasswordHelper } from '@renderer/helpers/PasswordHelper'
import { ToastHelper } from '@renderer/helpers/ToastHelper'

import { useActions } from '@renderer/hooks/useActions'
import { useLoginSessionSelector } from '@renderer/hooks/useAuthSelector'
import { useModalNavigate, useModalState } from '@renderer/hooks/useModalRouter'
import { useNeonCreateBackup } from '@renderer/hooks/useNeonBackupFile'

import { SideModalLayout } from '@renderer/layouts/SideModal'

import MdOutlineSave from '@renderer/assets/images/md-outline-save.svg?react'

import { AppError } from '@shared/helpers/SharedErrorHelper'
import type { TModalState } from '@shared/types/modal'

type TFormData = {
  password: string
}

const SuccessFooter = () => {
  const { t } = useTranslation('modals', { keyPrefix: 'confirmPasswordBackup' })
  const { modalNavigateWrapper } = useModalNavigate()

  return (
    <div className="flex w-full grow flex-col items-center justify-end gap-7">
      <ButtonDownloadPasswordQRCode />

      <Separator />

      <Button label={t('returnSettings')} className="w-56" onClick={modalNavigateWrapper(-1)} />
    </div>
  )
}

const ConfirmPasswordBackupModal = () => {
  const { t } = useTranslation('modals', { keyPrefix: 'confirmPasswordBackup' })
  const { t: tCommon } = useTranslation('common')
  const { loginSessionRef } = useLoginSessionSelector()
  const { selectedFilePath, onSuccess } = useModalState<TModalState<'confirm-password-backup'>>()
  const { modalNavigate } = useModalNavigate()
  const { handleCreateBackup } = useNeonCreateBackup()

  const { actionData, actionState, handleAct, setDataFromEventWrapper, setError } = useActions<TFormData>({
    password: '',
  })

  const handleSubmit = async ({ password }: TFormData) => {
    if (!loginSessionRef.current) {
      throw new AppError(tCommon('errors.loginSessionIsNotDefined'))
    }

    const encryptedPassword = loginSessionRef.current.encryptedPassword

    const decryptedPassword = await window.api.sendAsync('encryption:decryptBasedOS', encryptedPassword)

    if (password.length === 0 || password !== decryptedPassword) {
      setError('password', t('error'))
      return
    }

    try {
      await handleCreateBackup(password, selectedFilePath)

      AnalyticsHelper.logEvent('backup_done')

      onSuccess()
      modalNavigate('success', {
        state: {
          heading: t('title'),
          headingIcon: <MdOutlineSave aria-hidden className="text-neon" />,
          subtitle: t('modalDescription'),
          footer: <SuccessFooter />,
        },
        replace: true,
      })
    } catch (error) {
      ToastHelper.error({ message: AppError.wrap(error, t('errorBackup')).displayMessage })
    }
  }

  return (
    <SideModalLayout
      heading={t('title')}
      headingIcon={<MdOutlineSave aria-hidden className="text-neon" />}
      contentClassName="flex flex-col"
    >
      <p className="mb-5 text-xs">{t('description')}</p>

      <form className="flex grow flex-col justify-between" onSubmit={handleAct(handleSubmit)}>
        <div className="flex flex-col gap-y-3">
          <Input
            label={t('inputLabel')}
            placeholder={t('inputPlaceholder')}
            error={!!actionState.errors.password}
            value={actionData.password}
            maxLength={PasswordHelper.maximumPasswordLength}
            onChange={setDataFromEventWrapper('password')}
            compacted
            type="password"
          />

          {actionState.errors.password && <AlertErrorBanner message={actionState.errors.password} />}
        </div>

        <div className="flex w-full flex-col items-center">
          <Banner
            type="warningOrange"
            message={
              <span>
                {t('warning')} <span className="text-orange">{t('warningHighlighted')}</span>
              </span>
            }
          />

          <Separator className="my-7" />

          <Button type="submit" label={t('buttonContinueLabel')} className="w-52" loading={actionState.isActing} flat />
        </div>
      </form>
    </SideModalLayout>
  )
}

export default ConfirmPasswordBackupModal
