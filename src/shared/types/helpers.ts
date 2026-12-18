import type { TBSServiceName } from '@cityofzion/bs-multichain'
import type { SeverityLevel } from '@sentry/electron'
import type { xdr } from '@stellar/stellar-sdk'
import type { JSX, ReactNode } from 'react'
import type { ToastT } from 'sonner'

import type { TCurrency, TLanguage } from './store'

export type TAccountHelperPredicateParams = {
  address: string
  blockchain: TBSServiceName
}

export type TBuyAndSellTokensHelperType = 'buy' | 'sell'

export type TBuyAndSellTokensHelperBuildUrlParams = {
  type: TBuyAndSellTokensHelperType
  currency: TCurrency
  merchantTransactionId: string
  address?: string
  refundAddress?: string
}

export type TCurrencyHelperFormatOptions = {
  currency: TCurrency
  minimumFractionDigits?: number
  maximumFractionDigits?: number
  showZero?: boolean
  approximateSymbol?: boolean
}

export type TSkinHelperColorSkin = {
  id: string
  color: string
}

export type TSkinHelperLocalSkin = {
  blockchain: TBSServiceName
  collectionHash: string
  component: JSX.Element
}

export type TStringHelperRemoveSpecialCharacterOptions = {
  allowSpaces?: boolean
  allowDots?: boolean
  trimText?: boolean
}

export type TStringHelperCapitalizeOptions = {
  preserveRest?: boolean
}

export type TDateHelperFormatLocalizedOptions = {
  format: string
  language: TLanguage
}

export type TToastHelperToastOptions = Omit<ToastT, 'id'> & {
  message: ReactNode
  id?: string | number
}

export type TToastHelperToastProps = {
  message: ReactNode
  className?: string
  sonnerId: string | number
  icon?: JSX.Element
  closeable?: boolean
}

export type TDateHelperCalculateDateSelectionMaxOneYearParams = {
  dateFrom: Date
  dateTo: Date
}

export type TDateHelperCalculateDateFromSelectionMaxOneYearResponse = {
  dateFrom: Date
  dateTo?: Date
}

export type TDateHelperCalculateDateToSelectionMaxOneYearResponse = {
  dateTo: Date
  dateFrom?: Date
}

export type TLoggerHelperOptions = {
  where: string
  operation?: string
}

export type TSentryHelperOptions = TLoggerHelperOptions & {
  level: SeverityLevel
}

export type TNetworkHelperIsNeoxAntiMevParams = {
  blockchain: TBSServiceName
  networkId: string
  url: string
}

export type TStellarScheduledPaymentsContractType = 'Flat' | 'Royalties' | 'Mix'

export type TStellarScheduledPaymentsStatus = 'Active' | 'Paused' | 'Ended'

export type TStellarScheduledPaymentsFrequency = 'once' | 'weekly' | 'monthly'

export type TStellarScheduledPaymentsContractError =
  | 'agreementNotFound'
  | 'paymentNotDue'
  | 'afterEnd'
  | 'invalidWindow'
  | 'invalidAmount'
  | 'invalidBps'
  | 'insufficientBalance'
  | 'wrongStatus'

export type TStellarScheduledPaymentsAgreement = {
  id: string
  payer: string
  receiver: string
  tokenContractId: string
  contractType: TStellarScheduledPaymentsContractType
  // Raw i128 amount (SAC tokens always use 7 decimals)
  flatAmount: string
  percentBps: number
  // Unix timestamps in seconds
  paymentTimestamps: number[]
  nextPaymentIndex: number
  lastAmountPaid: string
  status: TStellarScheduledPaymentsStatus
}

export type TStellarScheduledPaymentsPaymentRecord = {
  agreementId: string
  receiver: string
  tokenContractId: string
  amount: string
  timestamp: number
}

export type TStellarScheduledPaymentsHelperNetworkParams = {
  networkId: string
}

export type TStellarScheduledPaymentsHelperBuildTimestampsParams = {
  firstPaymentDate: Date
  frequency: TStellarScheduledPaymentsFrequency
  numberOfPayments: number
}

export type TStellarScheduledPaymentsHelperAction =
  | {
      type: 'create'
      receiverAddress: string
      tokenContractId: string
      // Raw i128 amount
      amount: string
      paymentTimestamps: number[]
    }
  | {
      type: 'execute' | 'pause' | 'resume' | 'end'
      agreementId: string
    }

export type TStellarScheduledPaymentsHelperBuildTransactionParams = TStellarScheduledPaymentsHelperNetworkParams & {
  payerAddress: string
  action: TStellarScheduledPaymentsHelperAction
}

export type TStellarSmartWalletHelperOwnerParams = TStellarScheduledPaymentsHelperNetworkParams & {
  ownerAddress: string
}

export type TStellarSmartWalletHelperInvokeParams = TStellarSmartWalletHelperOwnerParams & {
  contractId: string
  method: string
  args: xdr.ScVal[]
}

export type TEthereumScheduledPaymentsBlockchain = 'ethereum' | 'neox'

export type TEthereumScheduledPaymentsHelperNetworkParams = {
  networkId: string
  // RPC used to read and send transactions, which is not the selected one when that one is an anti-MEV RPC (Neo X)
  rpcUrl: string
}

export type TEthereumScheduledPaymentsAllowance = {
  amount: bigint
  spent: bigint
  resetTimeMin: number
  lastResetMin: number
  nonce: number
}

// Transaction sent by an owner account through the blockchain service, which signs it (software key or Ledger)
export type TEthereumScheduledPaymentsPayload = {
  to: string
  data: string
  value?: string
}
