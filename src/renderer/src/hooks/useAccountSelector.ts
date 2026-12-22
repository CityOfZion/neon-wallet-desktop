import { useCallback } from 'react'

import type { TBSServiceName } from '@cityofzion/bs-multichain'
import { useStore } from 'react-redux'

import { AccountHelper } from '@renderer/helpers/AccountHelper'
import { SelectorHelper } from '@renderer/helpers/SelectorHelper'

import type { TRootState } from '@renderer/types/redux'
import { SharedAccountHelper } from '@shared/helpers/SharedAccountHelper'
import type { TAccountHelperPredicateParams } from '@shared/types/helpers'
import type { TAccount, TAccountWithWallet, TWallet } from '@shared/types/store'

import { createAppSelector, useAppSelector } from './useRedux'

export const selectAccounts = createAppSelector(
  [state => state.auth.data.applicationDataByLoginType, state => state.auth.memoryData.loginSession],
  (applicationDataByLoginType, loginSession) => {
    if (!loginSession?.type) return SelectorHelper.fallbackToEmptyArray<TAccount>()

    const accounts = applicationDataByLoginType[loginSession.type].wallets.flatMap(wallet => wallet.accounts)

    return SelectorHelper.fallbackToEmptyArray<TAccount>(AccountHelper.orderAccounts(accounts))
  }
)

export const selectAccountsByBlockchains = (blockchains: TBSServiceName[]) =>
  createAppSelector(
    [state => state.auth.data.applicationDataByLoginType, state => state.auth.memoryData.loginSession],
    (applicationDataByLoginType, loginSession) => {
      if (!loginSession?.type) return SelectorHelper.fallbackToEmptyArray<TAccount>()

      const accounts = applicationDataByLoginType[loginSession.type].wallets.flatMap(wallet =>
        wallet.accounts.filter(account => blockchains.some(blockchain => blockchain === account.blockchain))
      )

      return SelectorHelper.fallbackToEmptyArray<TAccount>(AccountHelper.orderAccounts(accounts))
    }
  )

const selectOwnAccounts = createAppSelector(
  [state => state.auth.data.applicationDataByLoginType, state => state.auth.memoryData.loginSession],
  (applicationDataByLoginType, loginSession) => {
    if (!loginSession?.type) return SelectorHelper.fallbackToEmptyArray<TAccount>()

    const accounts = applicationDataByLoginType[loginSession.type].wallets.flatMap(wallet =>
      wallet.accounts.filter(account => account.type !== 'watch' || wallet.type === 'hardware')
    )

    return SelectorHelper.fallbackToEmptyArray<TAccount>(AccountHelper.orderAccounts(accounts))
  }
)

const selectIsHardwareWallet = (wallet?: TWallet) =>
  createAppSelector(
    [state => state.auth.data.applicationDataByLoginType, state => state.auth.memoryData.loginSession],
    (applicationDataByLoginType, loginSession) => {
      const loginSessionType = loginSession?.type

      if (!loginSessionType || !wallet) return false

      return applicationDataByLoginType[loginSessionType].wallets.some(
        ({ id, type }) => id === wallet.id && type === 'hardware'
      )
    }
  )

const selectIsConnectedHardwareWallet = (wallet?: TWallet) =>
  createAppSelector(
    [state => state.auth.data.applicationDataByLoginType, state => state.auth.memoryData.loginSession],
    (applicationDataByLoginType, loginSession) => {
      const loginSessionType = loginSession?.type

      if (!loginSessionType || !wallet) return false

      const storedWallet = applicationDataByLoginType[loginSessionType].wallets.find(({ id }) => id === wallet.id)

      if (storedWallet?.type !== 'hardware') return false

      return storedWallet.accounts.some(account => account.type === 'hardware')
    }
  )

const selectIsDisconnectedHardwareWalletAccount = (account?: TAccount) =>
  createAppSelector(
    [state => state.auth.data.applicationDataByLoginType, state => state.auth.memoryData.loginSession],
    (applicationDataByLoginType, loginSession) => {
      const loginSessionType = loginSession?.type

      if (!loginSessionType || !account) return false

      const wallet = applicationDataByLoginType[loginSessionType].wallets.find(({ id }) => id === account.idWallet)

      if (wallet?.type !== 'hardware') return false

      return wallet.accounts.find(SharedAccountHelper.predicate(account))?.type !== 'hardware'
    }
  )

const selectAccountsWithWallet = createAppSelector(
  [state => state.auth.data.applicationDataByLoginType, state => state.auth.memoryData.loginSession],
  (applicationDataByLoginType, loginSession) => {
    if (!loginSession?.type) return SelectorHelper.fallbackToEmptyArray<TAccountWithWallet>()

    const accountsWithWallet = applicationDataByLoginType[loginSession.type].wallets.flatMap(wallet =>
      wallet.accounts.map<TAccountWithWallet>(account => ({ ...account, wallet }))
    )

    return SelectorHelper.fallbackToEmptyArray<TAccountWithWallet>(AccountHelper.orderAccounts(accountsWithWallet))
  }
)

const selectAccountsByWalletId = (walletId: string) =>
  createAppSelector(
    [state => state.auth.data.applicationDataByLoginType, state => state.auth.memoryData.loginSession],
    (applicationDataByLoginType, loginSession) => {
      if (!loginSession?.type) return SelectorHelper.fallbackToEmptyArray<TAccount>()

      const accounts =
        applicationDataByLoginType[loginSession.type].wallets.find(wallet => wallet.id === walletId)?.accounts || []

      return SelectorHelper.fallbackToEmptyArray<TAccount>(AccountHelper.orderAccounts(accounts))
    }
  )

const selectAccountsWithWalletMap = createAppSelector([selectAccountsWithWallet], accountsWithWallet => {
  const map = new Map<string, TAccountWithWallet>()
  accountsWithWallet.forEach(account => {
    map.set(SharedAccountHelper.buildAccountKey(account), account)
  })
  return map
})

const selectAccountsMap = createAppSelector([selectAccounts], accounts => {
  const map = new Map<string, TAccount>()
  accounts.forEach(account => {
    map.set(SharedAccountHelper.buildAccountKey(account), account)
  })
  return map
})

export const useAccountsSelector = () => {
  const { value, ref } = useAppSelector(selectAccounts)

  return { accounts: value, accountsRef: ref }
}

export const useAccountsByBlockchainsSelector = (blockchains: TBSServiceName[]) => {
  const { value: accountsByBlockchains, ref: accountsByBlockchainsRef } = useAppSelector(
    selectAccountsByBlockchains(blockchains)
  )

  return { accountsByBlockchains, accountsByBlockchainsRef }
}

export const useOwnAccountsSelector = () => {
  const { value: ownAccounts, ref: ownAccountsRef } = useAppSelector(selectOwnAccounts)

  return { ownAccounts, ownAccountsRef }
}

export const useAccountsByWalletIdSelector = (walletId: string) => {
  const { value, ref } = useAppSelector(selectAccountsByWalletId(walletId))

  return { accountsByWalletId: value, accountsByWalletIdRef: ref }
}

export const useAccountsWithWalletSelector = () => {
  const { value, ref } = useAppSelector(selectAccountsWithWallet)

  return { accountsWithWallet: value, accountsWithWalletRef: ref }
}

export const useIsHardwareWalletSelector = (wallet?: TWallet) => {
  const { value, ref } = useAppSelector(selectIsHardwareWallet(wallet))

  return { isHardwareWallet: value, isHardwareWalletRef: ref }
}

export const useIsDisconnectedHardwareWalletAccountSelector = (account?: TAccount) => {
  const { value, ref } = useAppSelector(selectIsDisconnectedHardwareWalletAccount(account))

  return { isDisconnectedHardwareWalletAccount: value, isDisconnectedHardwareWalletAccountRef: ref }
}

export const useCheckIsDisconnectedHardwareWalletAccount = () => {
  const store = useStore<TRootState>()

  const checkIsDisconnectedHardwareWalletAccount = useCallback(
    (account: TAccount) => selectIsDisconnectedHardwareWalletAccount(account)(store.getState()),
    [store]
  )

  return { checkIsDisconnectedHardwareWalletAccount }
}

export const useCheckIsConnectedHardwareWallet = () => {
  const store = useStore<TRootState>()

  const checkIsConnectedHardwareWallet = useCallback(
    (wallet: TWallet) => selectIsConnectedHardwareWallet(wallet)(store.getState()),
    [store]
  )

  return { checkIsConnectedHardwareWallet }
}

export const useAccountsWithWalletMapSelector = () => {
  const { ref: accountsWithWalletMapRef, value: accountsWithWalletMap } = useAppSelector(selectAccountsWithWalletMap)
  return { accountsWithWalletMapRef, accountsWithWalletMap }
}

export const useAccountsMapSelector = () => {
  const { ref: accountsMapRef, value: accountsMap } = useAppSelector(selectAccountsMap)
  return { accountsMapRef, accountsMap }
}

export const useAccountUtils = () => {
  const { accountsMapRef } = useAccountsMapSelector()

  const doesAccountExist = useCallback(
    (params: TAccountHelperPredicateParams) => accountsMapRef.current.has(SharedAccountHelper.buildAccountKey(params)),
    [accountsMapRef]
  )

  return { doesAccountExist }
}
