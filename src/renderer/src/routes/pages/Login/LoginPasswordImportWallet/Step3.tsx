import { Fragment, useEffect } from 'react'

import { BSKeychainHelper } from '@cityofzion/blockchain-service'
import type { TBSServiceName } from '@cityofzion/bs-multichain'
import { useTranslation } from 'react-i18next'
import { Location, useLocation, useNavigate } from 'react-router'

import { Banner } from '@renderer/components/Banner'
import { Button } from '@renderer/components/Button'
import { IconButton } from '@renderer/components/IconButton'
import { Textarea } from '@renderer/components/Textarea'
import { Tooltip } from '@renderer/components/Tooltip'

import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { TestHelper } from '@renderer/helpers/TestHelper'

import { useImportAction } from '@renderer/hooks/useImportAction'
import { TUseImportFromFileActionsData, useImportFromFile } from '@renderer/hooks/useImportFromFile'
import { useModalNavigate } from '@renderer/hooks/useModalRouter'

import MdClose from '@renderer/assets/images/md-close.svg?react'
import TbFileImport from '@renderer/assets/images/tb-file-import.svg?react'

import { TAccountsToImport, TUseCreateWalletParams } from '@shared/types/blockchain'
import type {
  TUseNeonBackupGeneratedData,
  TUseNeonMigrateGeneratedData,
  TUseNep6GeneratedData,
} from '@shared/types/hooks'

type TLocationState = {
  password: string
  isMigration?: boolean
}

export const LoginPasswordImportWalletStep3Content = () => {
  const { t } = useTranslation('pages', { keyPrefix: 'welcome.importWallet.keyStep' })
  const { t: tCommon } = useTranslation('common')
  const navigate = useNavigate()
  const { state } = useLocation() as Location<TLocationState>
  const { modalErase, modalNavigate } = useModalNavigate()

  const submitAddress = async (address: string) => {
    const wallet: TUseCreateWalletParams = { name: tCommon('wallet.watchAccount') }
    const serviceNames = BlockchainServiceHelper.bsAggregator.getBlockchainNameByAddress(address)

    const accounts: TAccountsToImport = serviceNames.map(serviceName => ({
      address: address,
      blockchain: serviceName,
      type: 'watch',
    }))

    navigate('/login-import-wallet-setup/4', {
      state: { wallets: [{ ...wallet, accounts }], password: state.password },
    })
  }

  const openAccountsSelection = (mnemonicOrKey: string, wallet: TUseCreateWalletParams) => {
    modalNavigate('import-accounts-selection', {
      state: {
        mnemonicOrKey,
        onImport: (accounts: TAccountsToImport) => {
          modalErase()
          navigate('/login-import-wallet-setup/4', {
            state: { wallets: [{ ...wallet, accounts }], password: state.password },
          })
        },
      },
    })
  }

  const submitKey = async (key: string) => {
    openAccountsSelection(key, { name: tCommon('wallet.importedName') })
  }

  const submitMnemonic = async (mnemonic: string) => {
    openAccountsSelection(mnemonic, {
      name: tCommon('wallet.mnemonicWalletName'),
      mnemonic: BSKeychainHelper.normalizeMnemonic(mnemonic),
    })
  }

  const submitEncryptedKey = async (input: string) => {
    const handleDecrypt = async (key: string, address: string, blockchain: TBSServiceName) => {
      modalNavigate(-2)

      const wallet: TUseCreateWalletParams = { name: tCommon('wallet.encryptedName') }
      const accounts: TAccountsToImport = [{ address, blockchain, key, type: 'standard' }]

      navigate('/login-import-wallet-setup/4', {
        state: { wallets: [{ ...wallet, accounts }], password: state.password },
      })
    }

    const handleSelect = async ([blockchain]: TBSServiceName[]) => {
      modalNavigate('decrypt-key', {
        state: {
          encryptedKey: input,
          blockchain,
          onDecrypt: (key: string, address: string) => handleDecrypt(key, address, blockchain),
        },
      })
    }

    modalNavigate('blockchain-selection', {
      state: {
        heading: t('importEncryptedTitle'),
        headingIcon: <TbFileImport aria-hidden />,
        description: t('importEncryptedDescription'),
        subtitle: t('importEncryptedSubtitle'),
        withBackButton: false,
        onSelect: handleSelect,
      },
    })
  }

  const handleFileSubmit = async (data: TUseImportFromFileActionsData) => {
    if (!data.content || !data.path || !data.type) return

    if (data.type === 'migrate') {
      const onDecrypt = ({ accountsToCreate, contactsToCreate, walletToCreate }: TUseNeonMigrateGeneratedData) => {
        modalErase()
        navigate('/login-import-wallet-setup/4', {
          state: {
            wallets: [{ ...walletToCreate, accounts: accountsToCreate }],
            password: state.password,
            contacts: contactsToCreate,
          },
        })
      }

      modalNavigate('neon-migrate-step-3', { state: { content: data.content, onDecrypt } })

      return
    }

    if (data.type === 'nep6') {
      const onDecrypt = ({ accountsToCreate, walletToCreate }: TUseNep6GeneratedData) => {
        modalErase()
        navigate('/login-import-wallet-setup/4', {
          state: {
            wallets: [{ ...walletToCreate, accounts: accountsToCreate }],
            password: state.password,
          },
        })
      }

      modalNavigate('nep6-backup-import-step-3', { state: { content: data.content, onDecrypt } })

      return
    }

    modalNavigate('confirm-password-recover', {
      state: {
        data,
        onDecrypt: (data: TUseNeonBackupGeneratedData) => {
          modalErase()
          navigate('/login-import-wallet-setup/4', { state: { ...data, password: state.password } })
        },
      },
    })
  }

  const importActions = useImportAction({
    encrypted: submitEncryptedKey,
    key: submitKey,
    mnemonic: submitMnemonic,
    address: submitAddress,
  })

  const fileActions = useImportFromFile()

  const fileName = fileActions.actionData.path?.split(/[\\/]/).filter(Boolean).pop()

  useEffect(() => {
    if (!importActions.actionData.text) {
      return
    }

    fileActions.reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [importActions.actionData.text])

  useEffect(() => {
    if (!fileActions.actionData?.path) {
      return
    }

    importActions.reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileActions.actionData.path])

  return (
    <Fragment>
      <p className="mt-10 text-center text-sm text-white">
        {!state.isMigration ? t('formTitle') : t('migrationFormTitle')}
      </p>

      <form
        className="mt-6 flex w-full grow flex-col items-center"
        onSubmit={
          state?.isMigration
            ? fileActions.handleAct(handleFileSubmit)
            : importActions.actionData.text
              ? importActions.handleAct(importActions.handleSubmit)
              : fileActions.handleAct(handleFileSubmit)
        }
      >
        {!state.isMigration && (
          <Textarea
            aria-label={t('inputLabel')}
            placeholder={t('inputPlaceholder')}
            containerClassName="mb-3"
            value={importActions.actionData.text}
            maxLength={1000}
            onChange={importActions.handleChange}
            pastable
            clearable
            multiline={importActions.actionData.inputType === 'mnemonic'}
            errorMessage={importActions.actionState.errors.text}
            disabled={!!fileName}
            {...TestHelper.buildTestObject('import-wallet-key-textarea')}
          />
        )}

        {fileName ? (
          <div className="bg-asphalt ring-neon/40 flex w-full items-center justify-between gap-2 rounded-sm p-3 ring-1">
            <div className="flex min-w-0 items-center gap-2">
              <div className="bg-neon/10 min-size-9 max-size-9 flex size-9 shrink-0 items-center justify-center rounded-sm">
                <TbFileImport aria-hidden className="text-neon min-size-5 max-size-5 size-5" />
              </div>

              <div className="flex min-w-0 flex-col">
                <Tooltip title={fileName}>
                  <span className="truncate text-sm font-medium text-white">{fileName}</span>
                </Tooltip>
                <span className="text-xs text-gray-300">{t('fileSelected')}</span>
              </div>
            </div>

            <Tooltip title={tCommon('general.remove')}>
              <IconButton
                aria-label={tCommon('general.remove')}
                type="button"
                compacted
                icon={<MdClose aria-hidden />}
                onClick={fileActions.reset}
              />
            </Tooltip>
          </div>
        ) : (
          <Button
            label={t('locateFileButtonLabel')}
            type="button"
            className="w-64"
            variant="outlined"
            clickableProps={{ className: 'px-5' }}
            onClick={fileActions.handleBrowse}
          />
        )}

        {state.isMigration && !fileActions.actionData.path && !fileActions.actionState.errors.path && (
          <Banner type="warning" message={t('neon2Warning')} className="mt-5" />
        )}

        <div className="mt-auto flex w-full justify-center">
          <Button
            label={tCommon('general.next')}
            className="mt-5 w-64"
            type="submit"
            disabled={importActions.actionData.text ? !importActions.actionState.isValid : !fileActions.actionData.path}
            loading={importActions.actionState.isActing || fileActions.actionState.isActing}
            {...TestHelper.buildTestObject('import-wallet-key-submit')}
          />
        </div>
      </form>
    </Fragment>
  )
}
