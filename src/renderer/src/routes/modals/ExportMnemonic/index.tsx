import { useMemo, useRef } from 'react'

import { useTranslation } from 'react-i18next'
import { useReactToPrint } from 'react-to-print'

import { Banner } from '@renderer/components/Banner'
import { Button } from '@renderer/components/Button'
import { Separator } from '@renderer/components/Separator'

import { ClipboardHelper } from '@renderer/helpers/ClipboardHelper'

import { useLoginSessionSelector } from '@renderer/hooks/useAuthSelector'
import { useModalState } from '@renderer/hooks/useModalRouter'

import { SideModalLayout } from '@renderer/layouts/SideModal'

import MdContentCopy from '@renderer/assets/images/md-content-copy.svg?react'
import PiPrinter from '@renderer/assets/images/pi-printer.svg?react'
import TbCircleKey from '@renderer/assets/images/tb-circle-key.svg?react'
import TbUpload from '@renderer/assets/images/tb-upload.svg?react'

import { AppError } from '@shared/helpers/SharedErrorHelper'
import type { TModalState } from '@shared/types/modal'

const ExportMnemonic = () => {
  const { wallet } = useModalState<TModalState<'export-mnemonic'>>()
  const { t } = useTranslation('modals', { keyPrefix: 'exportMnemonic' })
  const { t: tCommon } = useTranslation('common')
  const { loginSession } = useLoginSessionSelector()

  const ref = useRef<HTMLDivElement>(null)

  const words = useMemo(() => {
    if (!loginSession) {
      throw new AppError(tCommon('errors.loginSessionIsNotDefined'))
    }

    return window.api.sendSync('encryption:decryptBasedEncryptedSecretSync', {
      value: wallet.encryptedMnemonic || '',
      encryptedSecret: loginSession.encryptedPassword,
    })
  }, [loginSession, tCommon, wallet.encryptedMnemonic])

  const handlePrint = useReactToPrint({
    contentRef: ref,
    bodyClass: 'print-agreement',
  })

  return (
    <SideModalLayout
      heading={t('title')}
      headingIcon={<TbUpload aria-hidden />}
      contentClassName="flex flex-col items-center"
      size="md"
    >
      <div className="flex h-[84%] w-full flex-col items-center justify-between">
        <div className="flex w-full flex-col gap-6" ref={ref}>
          <div className="flex h-8.5 items-center justify-center rounded-sm bg-gray-600/15">{wallet.name}</div>
          <div className="text-center text-xs text-gray-100 print:hidden">{t('description')}</div>
          <div className="bg-asphalt flex min-h-24 flex-col rounded-sm p-2">
            <div className="mb-2 flex items-center gap-2">
              <TbCircleKey aria-hidden className="text-blue max-size-5 min-size-5 size-5" />
              <span className="text-sm text-white">{t('yourMnemonic')}</span>
            </div>

            <Separator />

            <ol className="flex flex-wrap justify-center gap-2 px-10 py-5">
              {words.split(' ').map((word, index) => (
                <li className="text-lg text-white" key={`${word}-${index}`}>
                  {index + 1}. {word}
                </li>
              ))}
            </ol>
          </div>
          <div className="flex justify-center gap-3 print:hidden">
            <Button
              label={t('copyButtonLabel')}
              variant="text"
              flat
              iconsOnEdge={false}
              leftIcon={<MdContentCopy aria-hidden />}
              onClick={ClipboardHelper.write.bind(null, words)}
            />

            <Button
              label={t('printButtonLabel')}
              variant="text"
              flat
              iconsOnEdge={false}
              leftIcon={<PiPrinter aria-hidden />}
              onClick={() => handlePrint()}
            />
          </div>

          <Banner type="error" message={t('warning')} className="mb-8 print:hidden" />
        </div>
      </div>
    </SideModalLayout>
  )
}

export default ExportMnemonic
