import { CaseReducer, PayloadAction } from '@reduxjs/toolkit'

import { UtilsHelper } from '@renderer/helpers/UtilsHelper'

import { AppError } from '@shared/helpers/SharedErrorHelper'
import { SharedI18nextHelper } from '@shared/helpers/SharedI18nextHelper'
import {
  TAccount,
  TEthereumSafe,
  TEthereumScheduledPayment,
  TLoginSession,
  TNotification,
  TSaveNotification,
  TStellarSmartWallet,
  TWallet,
} from '@shared/types/store'

import { TAuthReducer } from '.'

const { t } = SharedI18nextHelper.get()

const setLoginSession: CaseReducer<TAuthReducer, PayloadAction<TLoginSession | undefined>> = (state, action) => {
  state.memoryData.loginSession = action.payload
}

const resetTemporaryApplicationData: CaseReducer<TAuthReducer> = state => {
  state.data.applicationDataByLoginType.hardware = {
    wallets: [],
    notifications: [],
    shouldConfirmAction: false,
    stellarSmartWallets: [],
    ethereumSafes: [],
    ethereumScheduledPayments: [],
  }
  state.data.applicationDataByLoginType.key = {
    wallets: [],
    notifications: [],
    shouldConfirmAction: true,
    stellarSmartWallets: [],
    ethereumSafes: [],
    ethereumScheduledPayments: [],
  }
}

const setShouldConfirmAction: CaseReducer<TAuthReducer, PayloadAction<boolean>> = (state, action) => {
  const loginSessionType = state.memoryData.loginSession?.type
  if (!loginSessionType) return

  state.data.applicationDataByLoginType[loginSessionType].shouldConfirmAction = action.payload
}

// Wallet Reducers
const saveWallet: CaseReducer<TAuthReducer, PayloadAction<TWallet>> = (state, action) => {
  const loginSessionType = state.memoryData.loginSession?.type

  if (!loginSessionType) {
    throw new AppError(t('errors.loginSessionIsNotDefined'))
  }

  const wallet = action.payload
  const applicationData = state.data.applicationDataByLoginType[loginSessionType]
  const walletIndex = applicationData.wallets.findIndex(({ id }) => id === wallet.id)

  if (walletIndex < 0) {
    applicationData.wallets = [...applicationData.wallets, wallet]

    return
  }

  applicationData.wallets[walletIndex] = wallet
}

const deleteWallet: CaseReducer<TAuthReducer, PayloadAction<string>> = (state, action) => {
  const loginSessionType = state.memoryData.loginSession?.type

  if (!loginSessionType) {
    throw new AppError(t('errors.loginSessionIsNotDefined'))
  }

  const walletId = action.payload
  const applicationData = state.data.applicationDataByLoginType[loginSessionType]

  applicationData.wallets = applicationData.wallets.filter(({ id }) => id !== walletId)
}

// Account Reducers
const saveAccount: CaseReducer<TAuthReducer, PayloadAction<TAccount>> = (state, action) => {
  const loginSessionType = state.memoryData.loginSession?.type

  if (!loginSessionType) {
    throw new AppError(t('errors.loginSessionIsNotDefined'))
  }

  const account = action.payload
  const walletId = account.idWallet
  const applicationData = state.data.applicationDataByLoginType[loginSessionType]
  const wallet = applicationData.wallets.find(({ id }) => id === walletId)

  if (!wallet) {
    throw new AppError(t('errors.unexpectedError'))
  }

  const accountIndex = wallet.accounts.findIndex(({ id }) => id === account.id)

  if (accountIndex < 0) {
    wallet.accounts = [...wallet.accounts, account]

    return
  }

  wallet.accounts[accountIndex] = account
}

const deleteAccount: CaseReducer<TAuthReducer, PayloadAction<TAccount>> = (state, action) => {
  const loginSessionType = state.memoryData.loginSession?.type

  if (!loginSessionType) {
    throw new AppError(t('errors.loginSessionIsNotDefined'))
  }

  const accountToRemove = action.payload
  const walletId = accountToRemove.idWallet
  const applicationData = state.data.applicationDataByLoginType[loginSessionType]
  const wallet = applicationData.wallets.find(({ id }) => id === walletId)

  if (!wallet) {
    throw new AppError(t('errors.unexpectedError'))
  }

  wallet.accounts = wallet.accounts.filter(account => account.id !== accountToRemove.id)
}

// Notification Reducers
const saveNotification: CaseReducer<TAuthReducer, PayloadAction<TSaveNotification>> = (state, action) => {
  const loginSessionType = state.memoryData.loginSession?.type

  if (!loginSessionType) return

  const notification: TNotification = {
    id: UtilsHelper.uuid(),
    date: new Date().toJSON(),
    read: false,
    priority: 'low',
    provider: 'system',
    ...action.payload,
  }

  const applicationData = state.data.applicationDataByLoginType[loginSessionType]
  const foundIndex = applicationData.notifications.findIndex(({ id }) => id === notification.id)

  if (foundIndex < 0) {
    applicationData.notifications = [...applicationData.notifications, notification]

    new window.Notification(
      t(notification.title, { defaultValue: notification.title, value: notification.titleValue }),
      {
        body: t(notification.previewBody, {
          defaultValue: notification.previewBody,
          value: notification.previewBodyValue,
        }),
      }
    )

    return
  }

  applicationData.notifications[foundIndex] = notification
}

// Stellar Smart Wallet Reducers
const saveStellarSmartWallet: CaseReducer<TAuthReducer, PayloadAction<TStellarSmartWallet>> = (state, action) => {
  const loginSessionType = state.memoryData.loginSession?.type

  if (!loginSessionType) {
    throw new AppError(t('errors.loginSessionIsNotDefined'))
  }

  const smartWallet = action.payload
  const applicationData = state.data.applicationDataByLoginType[loginSessionType]
  const index = applicationData.stellarSmartWallets.findIndex(
    ({ address, networkId }) => address === smartWallet.address && networkId === smartWallet.networkId
  )

  if (index < 0) {
    applicationData.stellarSmartWallets = [...applicationData.stellarSmartWallets, smartWallet]

    return
  }

  applicationData.stellarSmartWallets[index] = smartWallet
}

// Ethereum Scheduled Payments Reducers
const saveEthereumSafe: CaseReducer<TAuthReducer, PayloadAction<TEthereumSafe>> = (state, action) => {
  const loginSessionType = state.memoryData.loginSession?.type

  if (!loginSessionType) {
    throw new AppError(t('errors.loginSessionIsNotDefined'))
  }

  const safe = action.payload
  const applicationData = state.data.applicationDataByLoginType[loginSessionType]
  const index = applicationData.ethereumSafes.findIndex(
    ({ address, networkId }) => address === safe.address && networkId === safe.networkId
  )

  if (index < 0) {
    applicationData.ethereumSafes = [...applicationData.ethereumSafes, safe]

    return
  }

  applicationData.ethereumSafes[index] = safe
}

const saveEthereumScheduledPayment: CaseReducer<TAuthReducer, PayloadAction<TEthereumScheduledPayment>> = (
  state,
  action
) => {
  const loginSessionType = state.memoryData.loginSession?.type

  if (!loginSessionType) {
    throw new AppError(t('errors.loginSessionIsNotDefined'))
  }

  const scheduledPayment = action.payload
  const applicationData = state.data.applicationDataByLoginType[loginSessionType]
  const index = applicationData.ethereumScheduledPayments.findIndex(({ id }) => id === scheduledPayment.id)

  if (index < 0) {
    applicationData.ethereumScheduledPayments = [...applicationData.ethereumScheduledPayments, scheduledPayment]

    return
  }

  applicationData.ethereumScheduledPayments[index] = scheduledPayment
}

export const authSliceReducers = {
  setLoginSession,

  resetTemporaryApplicationData,

  saveWallet,
  deleteWallet,

  saveAccount,
  deleteAccount,

  saveNotification,

  setShouldConfirmAction,

  saveStellarSmartWallet,

  saveEthereumSafe,
  saveEthereumScheduledPayment,
}
