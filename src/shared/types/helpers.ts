import type { TBSServiceName } from '@cityofzion/bs-multichain'
import type { SeverityLevel } from '@sentry/electron'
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

export type TStringHelperFormatListOptions = Intl.ListFormatOptions & {
  language: TLanguage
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
