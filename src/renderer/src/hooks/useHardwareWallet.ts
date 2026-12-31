import { useCallback, useEffect, useRef, useState } from 'react'

import { BSKeychainHelper, BSUtilsHelper, TBSAccount } from '@cityofzion/blockchain-service'
import type { TBSServiceName } from '@cityofzion/bs-multichain'
import { useTranslation } from 'react-i18next'

import { AccountHelper } from '@renderer/helpers/AccountHelper'

import { utilityReducerActions } from '@renderer/store/reducers/utility'
import { SharedAccountHelper } from '@shared/helpers/SharedAccountHelper'
import { AppError } from '@shared/helpers/SharedErrorHelper'
import { TUseHardwareWalletByUsbStatus } from '@shared/types/hooks'
import { TAccount, TLastIndexesByWallet, TWallet } from '@shared/types/store'

import { useEditAccount, useImportAccount } from './useAccountActions'
import { useAccountsWithWalletMapSelector } from './useAccountSelector'
import { useLoginSessionSelector } from './useAuthSelector'
import { useAppDispatch } from './useRedux'
import { useLastIndexesByWallet } from './useUtilitySelector'
import { useCreateWallet, useEditWallet } from './useWalletActions'
import { useWalletsSelector } from './useWalletSelector'

const CONNECT_MAX_ATTEMPTS = 10

export const useHardwareWalletByUsb = () => {
  const { t } = useTranslation('common')

  const { lastIndexesByWalletRef } = useLastIndexesByWallet()
  const { walletsRef } = useWalletsSelector()

  const [status, setStatus] = useState<TUseHardwareWalletByUsbStatus>('searching')

  const abortControllerRef = useRef<AbortController>(null)

  const getLastIndexesByWallet = () => {
    const lastIndexesByWallet: TLastIndexesByWallet = {}

    Object.entries(lastIndexesByWalletRef.current).forEach(([blockchain, lastIndexes]) => {
      lastIndexesByWallet[blockchain as TBSServiceName] = { ...lastIndexes }
    })

    walletsRef.current
      .filter(wallet => wallet.type === 'hardware')
      .forEach(wallet => {
        const firstAccount = wallet.accounts.find(account => account.order === 0)

        if (!firstAccount) return

        const maxOrder = Math.max(
          ...wallet.accounts.filter(account => account.blockchain === firstAccount.blockchain).map(({ order }) => order)
        )

        const lastIndexes = lastIndexesByWallet[firstAccount.blockchain] || {}
        const lastIndex = lastIndexes[firstAccount.address]

        if (lastIndex !== undefined && lastIndex >= maxOrder) return

        lastIndexesByWallet[firstAccount.blockchain] = { ...lastIndexes, [firstAccount.address]: maxOrder }
      })

    return lastIndexesByWallet
  }

  const connect = async () => {
    abortControllerRef.current = new AbortController()

    setStatus('searching')

    await window.api.sendAsync('hardwareWallet:disconnect')

    // Prevent a UI freeze when connecting the hardware wallet
    await BSUtilsHelper.wait(1000)

    for (let index = 0; index < CONNECT_MAX_ATTEMPTS; index++) {
      if (index > 0) {
        await BSUtilsHelper.wait(2000)
      }

      if (abortControllerRef.current.signal.aborted) {
        break
      }

      try {
        const info = await window.api.sendAsync('hardwareWallet:connectByUsb', {
          lastIndexesByWallet: getLastIndexesByWallet(),
        })

        if (abortControllerRef.current.signal.aborted) {
          await window.api.sendAsync('hardwareWallet:disconnect')
          break
        }

        setStatus('connected')

        // Improve the UX
        await BSUtilsHelper.wait(1000)

        return info
      } catch {
        /* empty */
      }
    }

    setStatus('not-connected')
    throw new AppError(t('hardwareWallet.errors.hardwareWalletNotFound'))
  }

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort()
    }
  }, [])

  return { connect, status, setStatus }
}

export const useCreateHardwareWallet = () => {
  const { t: tCommon } = useTranslation('common')
  const { editWallet } = useEditWallet()
  const { createWallet } = useCreateWallet()
  const { editAccount } = useEditAccount()
  const { importAccount } = useImportAccount()
  const { loginSessionRef } = useLoginSessionSelector()
  const { accountsWithWalletMapRef } = useAccountsWithWalletMapSelector()

  const createHardwareWallet = useCallback(
    async (accounts: TBSAccount<TBSServiceName>[]) => {
      if (!loginSessionRef.current) {
        throw new AppError(tCommon('errors.loginSessionIsNotDefined'))
      }

      const existentWalletsByBlockchain = new Map<TBSServiceName, TWallet>()
      const groupedAccountInfosByBlockchain = new Map<
        TBSServiceName,
        {
          existentAccount?: TAccount
          account: TBSAccount<TBSServiceName>
        }[]
      >()

      // Group accounts by blockchain and check if the wallet already exists
      accounts.forEach(account => {
        const existentAccount = accountsWithWalletMapRef.current.get(SharedAccountHelper.buildAccountKey(account))
        const existentWallet = existentAccount?.wallet

        const groupedInfo = groupedAccountInfosByBlockchain.get(account.blockchain) || []
        groupedInfo.push({ existentAccount, account })

        groupedAccountInfosByBlockchain.set(account.blockchain, groupedInfo)

        // If the wallet already exist, we reuse it
        if (existentWallet && !existentWalletsByBlockchain.has(account.blockchain)) {
          existentWalletsByBlockchain.set(account.blockchain, existentWallet)
        }
      })

      const newAccounts: TAccount[] = []

      for (const [blockchain, accountInfos] of groupedAccountInfosByBlockchain.entries()) {
        const existentWallet = existentWalletsByBlockchain.get(blockchain)

        let wallet: TWallet

        if (!existentWallet) {
          wallet = createWallet({
            name: tCommon('wallet.hardwareWalletName', { blockchain: tCommon(`blockchain.${blockchain}`) }),
            type: 'hardware',
          })
        } else {
          wallet = editWallet({
            wallet: existentWallet,
            data: {
              name: tCommon('wallet.hardwareWalletName', { blockchain: tCommon(`blockchain.${blockchain}`) }),
              type: 'hardware',
            },
          })
        }

        for (const info of accountInfos) {
          let account: TAccount | undefined

          if (info.existentAccount) {
            account = editAccount({
              account: info.existentAccount,
              data: {
                key: info.account.key,
                type: 'hardware',
              },
            })
          } else {
            account = await importAccount({
              address: info.account.address,
              blockchain: info.account.blockchain,
              type: 'hardware',
              key: info.account.key,
              wallet,
              order: BSKeychainHelper.extractIndexFromPath(info.account.bipPath!),
            })
          }

          newAccounts.push(account)
        }
      }

      return newAccounts
    },
    [loginSessionRef, accountsWithWalletMapRef, createWallet, tCommon, editWallet, editAccount, importAccount]
  )

  return { createHardwareWallet }
}

export const useAddAccountHardwareWallet = () => {
  const { t: tCommon } = useTranslation('common')
  const { importAccount } = useImportAccount()
  const { loginSessionRef } = useLoginSessionSelector()
  const dispatch = useAppDispatch()

  const addNewHardwareAccount = useCallback(
    async (wallet: TWallet, accountName?: string) => {
      if (!loginSessionRef.current) {
        throw new AppError(tCommon('errors.loginSessionIsNotDefined'))
      }

      if (wallet.type !== 'hardware') {
        throw new AppError(tCommon('hardwareWallet.errors.walletIsNotHardware'))
      }

      // When a wallet is hardware, all accounts are from the same blockchain
      const blockchain = wallet.accounts[0].blockchain
      const accountOrder = AccountHelper.getNextOrderOrMissing(wallet.accounts, blockchain)

      let serviceAccount: TBSAccount<TBSServiceName>
      let firstAccount: TBSAccount<TBSServiceName>

      try {
        serviceAccount = await window.api.sendAsync('hardwareWallet:getAccount', { index: accountOrder, blockchain })
        firstAccount = await window.api.sendAsync('hardwareWallet:getAccount', { index: 0, blockchain })
      } catch (error) {
        throw new AppError(tCommon('hardwareWallet.errors.hardwareWalletIsNotConnectOrUnlocked'), error)
      }

      const account = await importAccount({
        ...serviceAccount,
        type: 'hardware',
        wallet,
        order: accountOrder,
        name: accountName || tCommon('account.defaultName', { accountNumber: accountOrder + 1 }),
      })

      dispatch(
        utilityReducerActions.saveLastIndexByWallet({
          firstAccountAddress: firstAccount.address,
          index: accountOrder,
          blockchain,
        })
      )

      return account
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loginSessionRef, dispatch, importAccount]
  )

  return { addNewHardwareAccount }
}
