import { useCallback } from 'react'

import { BSKeychainHelper, hasWalletConnect } from '@cityofzion/blockchain-service'
import { useTranslation } from 'react-i18next'

import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { UtilsHelper } from '@renderer/helpers/UtilsHelper'
import { WalletKitHelper } from '@renderer/helpers/WalletKitHelper'

import { authReducerActions } from '@renderer/store/reducers/auth'
import { AppError } from '@shared/helpers/SharedErrorHelper'
import { TUseCreateWalletParams, TUseEditWalletParams } from '@shared/types/blockchain'
import { TWallet } from '@shared/types/store'

import { useLoginSessionSelector } from './useAuthSelector'
import { useAppDispatch } from './useRedux'
import { useWalletsSelector } from './useWalletSelector'

export const useCreateWallet = () => {
  const dispatch = useAppDispatch()
  const { loginSessionRef } = useLoginSessionSelector()
  const { t } = useTranslation('common')

  const createWallet = useCallback(
    ({ name, mnemonic, id, type, backupStatus }: TUseCreateWalletParams) => {
      if (!loginSessionRef.current) {
        throw new AppError(t('errors.loginSessionIsNotDefined'))
      }

      let encryptedMnemonic: string | undefined

      if (mnemonic) {
        encryptedMnemonic = window.api.sendSync('encryption:encryptBasedEncryptedSecretSync', {
          value: mnemonic,
          encryptedSecret: loginSessionRef.current.encryptedPassword,
        })
      }

      const newWallet: TWallet = {
        name,
        id: id || UtilsHelper.uuid(),
        encryptedMnemonic,
        type: type || 'standard',
        accounts: [],
        backupStatus: backupStatus || 'unsuccessful',
      }

      dispatch(authReducerActions.saveWallet(newWallet))

      return newWallet
    },
    [loginSessionRef, dispatch, t]
  )

  return { createWallet }
}

export const useDeleteWallet = () => {
  const dispatch = useAppDispatch()

  const deleteWallet = useCallback(
    async (wallet: TWallet) => {
      dispatch(authReducerActions.deleteWallet(wallet.id))

      const sessions = WalletKitHelper.kit.getActiveSessions()

      const addresses: string[] = []
      const chains: string[] = []

      for (const account of wallet.accounts) {
        const service = BlockchainServiceHelper.bsAggregator.blockchainServicesByName[account.blockchain]
        if (!hasWalletConnect(service)) continue

        addresses.push(account.address)
        chains.push(service.walletConnectService.chain)
      }

      const accountSessions = WalletKitHelper.filterSessions(Object.values(sessions), { addresses, chains })
      await Promise.allSettled(
        accountSessions.map(session =>
          WalletKitHelper.kit.disconnectSession({
            topic: session.topic,
            reason: WalletKitHelper.getError('USER_DISCONNECTED'),
          })
        )
      )
    },
    [dispatch]
  )

  return { deleteWallet }
}

export const useEditWallet = () => {
  const dispatch = useAppDispatch()
  const { loginSessionRef } = useLoginSessionSelector()
  const { t } = useTranslation('common')

  const editWallet = useCallback(
    ({ data, wallet }: TUseEditWalletParams) => {
      if (!loginSessionRef.current) {
        throw new AppError(t('errors.loginSessionIsNotDefined'))
      }

      let encryptedMnemonic = wallet.encryptedMnemonic

      if (data.mnemonic) {
        encryptedMnemonic = window.api.sendSync('encryption:encryptBasedEncryptedSecretSync', {
          value: data.mnemonic,
          encryptedSecret: loginSessionRef.current.encryptedPassword,
        })

        delete data.mnemonic
      }

      const editedWallet: TWallet = Object.assign({}, wallet, { ...data, encryptedMnemonic })

      dispatch(authReducerActions.saveWallet(editedWallet))

      return editedWallet
    },
    [loginSessionRef, dispatch, t]
  )

  return { editWallet }
}

export const useFindWalletByMnemonic = () => {
  const { loginSessionRef } = useLoginSessionSelector()
  const { walletsRef } = useWalletsSelector()

  // Returns the standard wallet that was created or imported with the given mnemonic, if there is one
  const findWalletByMnemonic = useCallback(
    async (mnemonic: string): Promise<TWallet | undefined> => {
      if (!loginSessionRef.current) return undefined

      const normalizedMnemonic = BSKeychainHelper.normalizeMnemonic(mnemonic)

      for (const wallet of walletsRef.current) {
        if (wallet.type !== 'standard' || !wallet.encryptedMnemonic) continue

        const walletMnemonic = await window.api.sendAsync('encryption:decryptBasedEncryptedSecret', {
          value: wallet.encryptedMnemonic,
          encryptedSecret: loginSessionRef.current.encryptedPassword,
        })

        if (BSKeychainHelper.normalizeMnemonic(walletMnemonic) === normalizedMnemonic) return wallet
      }

      return undefined
    },
    [loginSessionRef, walletsRef]
  )

  return { findWalletByMnemonic }
}
