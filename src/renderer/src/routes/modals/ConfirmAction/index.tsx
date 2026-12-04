import { Fragment } from 'react/jsx-runtime'
import { useTranslation } from 'react-i18next'

import { AlertErrorBanner } from '@renderer/components/AlertErrorBanner'
import { Button } from '@renderer/components/Button'
import { Input } from '@renderer/components/Input'
import { Separator } from '@renderer/components/Separator'

import { PasswordHelper } from '@renderer/helpers/PasswordHelper'

import { useActions } from '@renderer/hooks/useActions'
import { useLoginSessionSelector } from '@renderer/hooks/useAuthSelector'
import { useModalNavigate, useModalState } from '@renderer/hooks/useModalRouter'

import { SideModalLayout } from '@renderer/layouts/SideModal'

import MdCheckCircleOutline from '@renderer/assets/images/md-check-circle-outline.svg?react'
import TbAlertTriangle from '@renderer/assets/images/tb-alert-triangle.svg?react'

import { AppError } from '@shared/helpers/SharedErrorHelper'
import { TModalState } from '@shared/types/modal'

type TActionsData = {
  password: string
}

const ConfirmActionModal = () => {
  const { t } = useTranslation('modals', { keyPrefix: 'confirmAction' })
  const { t: tCommon } = useTranslation('common')
  const { loginSession } = useLoginSessionSelector()
  const { onSuccess, onCancel } = useModalState<TModalState<'confirm-action'>>()
  const { modalErase } = useModalNavigate()

  const { actionData, actionState, handleAct, setError, setDataFromEventWrapper } = useActions<TActionsData>({
    password: '',
  })

  const shouldPromptPassword = loginSession?.type === 'password'

  const handleSubmit = async () => {
    if (!loginSession) {
      throw new AppError(tCommon('errors.loginSessionIsNotDefined'))
    }

    if (shouldPromptPassword) {
      const encryptedPassword = loginSession.encryptedPassword
      const decryptedPassword = await window.api.sendAsync('encryption:decryptBasedOS', encryptedPassword)

      if (actionData.password.length === 0 || actionData.password !== decryptedPassword) {
        setError('password', t('passwordError'))
        return
      }
    }

    onSuccess()
    modalErase()
  }

  return (
    <SideModalLayout
      heading={t('title')}
      headingIcon={<TbAlertTriangle aria-hidden className="text-neon" />}
      contentClassName="flex flex-col"
      onErase={onCancel}
      onBack={onCancel}
    >
      <p className="mb-5 text-xs">{t('description')}</p>

      <form className="flex grow flex-col justify-between" onSubmit={handleAct(handleSubmit)}>
        {shouldPromptPassword && (
          <Fragment>
            <Input
              aria-label={t('inputLabel')}
              placeholder={t('inputPlaceholder')}
              error={!!actionState.errors.password}
              value={actionData.password}
              maxLength={PasswordHelper.maximumPasswordLength}
              onChange={setDataFromEventWrapper('password')}
              compacted
              type="password"
              autoFocus
            />

            {actionState.errors.password && <AlertErrorBanner message={actionState.errors.password} className="mt-5" />}
          </Fragment>
        )}

        <div className="mt-auto flex w-full flex-col items-center">
          <Separator className="my-7" />

          <Button
            className="w-60"
            leftIcon={<MdCheckCircleOutline aria-hidden />}
            iconsOnEdge={false}
            type="submit"
            label={t('confirmButtonLabel')}
            disabled={shouldPromptPassword ? !actionState.isValid : false}
          />
        </div>
      </form>
    </SideModalLayout>
  )
}

export default ConfirmActionModal
