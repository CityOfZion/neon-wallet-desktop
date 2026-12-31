import { useState } from 'react'

import { AnimatePresence, motion } from 'motion/react'
import { QRCodeSVG } from 'qrcode.react'
import { useTranslation } from 'react-i18next'

import { ActionStep } from '@renderer/components/ActionStep'
import { Button } from '@renderer/components/Button'
import { GreyAccountSelect } from '@renderer/components/GreyAccountSelect'
import { Input } from '@renderer/components/Input'
import { Separator } from '@renderer/components/Separator'

import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { ConstantsHelper } from '@renderer/helpers/ConstantsHelper'
import { StyleHelper } from '@renderer/helpers/StyleHelper'
import { UtilsHelper } from '@renderer/helpers/UtilsHelper'

import { useSelectedNetworkSelector } from '@renderer/hooks/useSettingsSelector'

import TbCopy from '@renderer/assets/images/tb-copy.svg?react'
import TbQrcode from '@renderer/assets/images/tb-qrcode.svg?react'
import TbSend from '@renderer/assets/images/tb-send.svg?react'
import TbStepInto from '@renderer/assets/images/tb-step-into.svg?react'

import { TAccount } from '@shared/types/store'

type TProps = {
  account?: TAccount
}

export const ReceivePageContent = ({ account }: TProps) => {
  const { t } = useTranslation('pages', { keyPrefix: 'receive' })

  const [selectedAccount, setSelectedAccount] = useState(account)
  const { network: solanaNetwork } = useSelectedNetworkSelector('solana')

  const solana = BlockchainServiceHelper.bsAggregator.blockchainServicesByName.solana
  const canReceiveSol =
    selectedAccount?.blockchain === 'solana' &&
    (selectedAccount.type === 'standard' || selectedAccount.type === 'hardware') &&
    solanaNetwork?.type === 'mainnet' &&
    solanaNetwork.id === solana.defaultNetwork.id &&
    solana.validateAddress(selectedAccount.address)

  const handleDownload = () => {
    UtilsHelper.downloadSVGToPng('QRCode', selectedAccount?.address)
  }

  return (
    <section className="flex min-h-0 w-full grow flex-col items-center overflow-y-auto rounded-sm bg-gray-800 py-10 text-sm">
      <div className="mb-12 flex w-full max-w-lg grow flex-col items-center">
        <ActionStep
          className="rounded-sm bg-gray-700/60 px-4"
          title={t('receivingAccountTitle')}
          leftIcon={<TbStepInto aria-hidden />}
        >
          <GreyAccountSelect hideHardwareWalletInfo selectedAccount={selectedAccount} onSelect={setSelectedAccount} />
        </ActionStep>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={selectedAccount?.address || 'no-account'}
            initial={{ opacity: 0, scale: 0.98, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -10 }}
            transition={{ duration: 0.2 }}
            className="mt-2 flex w-full flex-col items-center rounded-sm bg-gray-700/60 px-4"
          >
            <div className="my-3 flex w-full justify-between">
              <div className="flex items-center gap-x-2">
                <TbStepInto aria-hidden className="text-blue max-size-6 min-size-6 size-6" />
                <span>{t('yourReceivingAddress')}</span>
              </div>

              {!selectedAccount && <span className="text-xs text-gray-300">{t('selectAccountToGenerateCode')}</span>}
            </div>

            <Separator />

            <Input
              aria-label={t('addressInputLabel')}
              value={selectedAccount?.address || ''}
              compacted
              containerClassName="px-10 mt-4"
              placeholder={t('addressInputPlaceholder')}
              readOnly
              copyable={!!selectedAccount?.address}
            />

            <div
              className={StyleHelper.mergeStyles('my-6 rounded-sm border-4', {
                'border-white': selectedAccount?.address,
                'border-gray-700 bg-gray-800 p-4': !selectedAccount?.address,
              })}
            >
              {selectedAccount?.address ? (
                <QRCodeSVG
                  aria-label={selectedAccount.address}
                  id="QRCode"
                  size={172}
                  value={selectedAccount.address}
                  marginSize={4}
                />
              ) : (
                <TbQrcode aria-hidden className="max-size-35 min-size-35 size-35 text-green-700" />
              )}
            </div>
          </motion.div>
        </AnimatePresence>

        {canReceiveSol && (
          <details key={selectedAccount.id} className="my-3 w-full rounded-sm bg-gray-700/60 p-3">
            <summary className="cursor-pointer font-bold hover:text-white focus-visible:underline active:opacity-80">
              {t('solFunding.title')}
            </summary>
            <p className="mt-2 leading-relaxed text-gray-100">{t('solFunding.description')}</p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
              <a
                className="text-blue hover:text-blue/80 active:text-blue/70 underline focus-visible:text-white"
                href={ConstantsHelper.solanaUsdcToSolUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('solFunding.swapLabel')}
              </a>
              <a
                className="text-blue hover:text-blue/80 active:text-blue/70 underline focus-visible:text-white"
                href={ConstantsHelper.baseUsdcToSolUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('solFunding.bridgeLabel')}
              </a>
              <a
                className="text-blue hover:text-blue/80 active:text-blue/70 underline focus-visible:text-white"
                href={ConstantsHelper.bnbUsdcToSolUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('solFunding.bnbBridgeLabel')}
              </a>
              <a
                className="text-blue hover:text-blue/80 active:text-blue/70 underline focus-visible:text-white"
                href={ConstantsHelper.arbitrumUsdcToSolUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('solFunding.arbitrumBridgeLabel')}
              </a>
            </div>
          </details>
        )}
      </div>

      <Button
        label={!selectedAccount?.address ? t('sendQRCode') : t('downloadQRCode')}
        className="w-64"
        disabled={!selectedAccount?.address}
        iconsOnEdge={false}
        leftIcon={!selectedAccount?.address ? <TbSend aria-hidden /> : <TbCopy aria-hidden />}
        onClick={handleDownload}
      />
    </section>
  )
}
