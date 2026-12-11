import { FormEvent, MouseEvent } from 'react'

import type { TBSToken, TTransactionDefault, TTransactionUtxo } from '@cityofzion/blockchain-service'
import type { TBSServiceName } from '@cityofzion/bs-multichain'
import type { TBSNeo3Name } from '@cityofzion/bs-neo3'
import type { TBSStellarName } from '@cityofzion/bs-stellar'
import zod from 'zod'

import type { neonBackupContentSchema, neonBackupDataSchema } from '@shared/schemas/neon-backup'
import {
  type TAccountsToImport,
  type TCreateWalletAndAccountParam,
  type TNetwork,
  type TUseCreateWalletParams,
} from '@shared/types/blockchain'

import type { TStellarScheduledPaymentsHelperAction } from './helpers'
import type { TUseBalanceResult } from './query'
import type { TAccount, TContact, TSelectedNetworks } from './store'

export type TUseActionsData = Record<string, any>

export type TUseActionsOptions = {
  clearErrorsOnChange?: boolean
}

export type TUseActionsErrors<T> = Record<keyof T, string | undefined>

export type TUseActionsChanged<T> = Record<keyof T, boolean>

export type TUseActionsActionState<T> = {
  hasChanged: boolean
  isValid: boolean
  isActing: boolean
  errors: TUseActionsErrors<T>
  changed: TUseActionsChanged<T>
  hasActed: boolean
}

export type TUseActionsReturn<T> = {
  actionData: T
  actionDataRef: React.MutableRefObject<T>
  setData: (values: Partial<T> | ((prev: T) => Partial<T>)) => void
  setError: (key: keyof T, error: string) => void
  setDataFromEventWrapper: (key: keyof T) => (event: any) => void
  clearErrors: (key?: keyof T | (keyof T)[]) => void
  actionState: TUseActionsActionState<T>
  actionStateRef: React.MutableRefObject<TUseActionsActionState<T>>
  handleAct: (callback: (data: T) => void | Promise<void>) => (event: FormEvent | MouseEvent) => Promise<void>
  reset: () => void
}

export type TUseImportActionInputType = 'key' | 'mnemonic' | 'encrypted' | 'address'

export type TUseHardwareWalletByUsbStatus = 'searching' | 'connected' | 'not-connected'

//* useTransactions types *//

export type TUseTransactionsProps = {
  accounts: TAccount[]
  dateFrom: Date
  dateTo: Date
  shouldUseFullTransactionsService: boolean
}

export type TUseTransactionsTransaction = TBSServiceName extends infer N
  ? N extends TBSServiceName
    ? TTransactionDefault<N> | TTransactionUtxo<N>
    : never
  : never

export type TUseTransactionsGroupedTransactionsByDate = {
  date: string
  transactions: TUseTransactionsTransaction[]
}

export type TUseTransactionsBuildTransactionsQueryKeyParams = {
  address: string
  blockchain: TBSServiceName
  network: TNetwork
  dateFrom?: Date
  dateTo?: Date
  page?: number
}

export type TUseTransactionsBuildTransactionsAggregatedQueryKeyParams = {
  dateFrom?: Date
  dateTo?: Date
  accounts?: TAccount[]
  networksByBlockchain?: TSelectedNetworks
}

//* Backup and migrate types *//

export type TUseImportNep6Account = {
  address: string
  label: string
  key: string
  blockchain: TBSServiceName
}

export type TUseImportNep6DecryptedAccount = TUseImportNep6Account & {
  decryptedKey: string
}

export type TUseNeonMigrateContacts = {
  addresses: { address: string; blockchain: TBSServiceName }[]
  name: string
}

export type TUseNeonMigrateParsedContent = {
  accounts: TUseImportNep6Account[]
  contacts: TUseNeonMigrateContacts[]
}

export type TUseNep6ParsedContent = {
  accounts: TUseImportNep6Account[]
}

export type TUseNeonMigrateData = {
  content: TUseNeonMigrateParsedContent
  type: 'migrate'
}

export type TUseNep6Data = {
  content: TUseNep6ParsedContent
  type: 'nep6'
}

export type TUseNeonMigrateGeneratedData = {
  walletToCreate: TUseCreateWalletParams
  accountsToCreate: TAccountsToImport
  contactsToCreate: TContact[]
}

export type TUseNep6GeneratedData = {
  walletToCreate: TUseCreateWalletParams
  accountsToCreate: TAccountsToImport
}

export type TUseNeonBackupAccount = zod.infer<typeof neonBackupDataSchema>['wallets'][0]['accounts'][0]
export type TUseNeonBackupWallet = zod.infer<typeof neonBackupDataSchema>['wallets'][0]

export type TUseNeonBackupContentSchema = zod.infer<typeof neonBackupContentSchema>
export type TUseNeonBackupDataSchema = zod.infer<typeof neonBackupDataSchema>
export type TUseNeonBackupData = { content: TUseNeonBackupContentSchema; type: 'backup' }
export type TUseNeonBackupDeprecatedData = { content: string; type: 'backup-deprecated' }

export type TUseNeonBackupGeneratedData = {
  wallets: TCreateWalletAndAccountParam[]
  contacts?: TContact[]
}

export type TUseNeo3VoteCalculateVoteFeeParams = {
  neo3Account?: TAccount<TBSNeo3Name>
  candidatePubKey: string
}

export type TUseNeo3VoteValidationsParams = {
  balanceQuery: TUseBalanceResult
  gasFee?: string
}

export type TUseNeo3VoteBuildGetCandidatesToVoteQueryKeyParams = {
  neo3Network: TNetwork
}

export type TUseNeo3VoteBuildGetVoteDetailsByAddressQueryKeyParams = {
  neo3Network: TNetwork
  address?: string
}

export type TUseNeo3VoteBuildCalculateVoteFeeQueryKeyParams = {
  neo3Network: TNetwork
  candidatePubKey: string
  neo3Account?: TAccount<TBSNeo3Name>
}

export type TUseStellarPersistTrustlineMutationParams = {
  stellarAccount: TAccount<TBSStellarName>
  token: TBSToken
  limit?: string
}

// Scheduled payments are paid from the account itself or from its Smart Wallet, which allows automatic execution
export type TStellarScheduledPaymentsPayer = 'account' | 'smartWallet'

export type TUseStellarScheduledPaymentsMutationParams = {
  stellarAccount: TAccount<TBSStellarName>
  action: TStellarScheduledPaymentsHelperAction
  payer?: TStellarScheduledPaymentsPayer
}

export type TUseStellarSmartWalletTransferMutationParams = {
  stellarAccount: TAccount<TBSStellarName>
  type: 'deposit' | 'withdraw'
  tokenContractId: string
  // Raw i128 amount
  amount: string
}
