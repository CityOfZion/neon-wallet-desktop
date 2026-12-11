import type { TAccount } from '@shared/types/store'

export type TScheduledPaymentsBlockchain = 'stellar' | 'ethereum' | 'neox'

export type TScheduledPaymentsAccount = TAccount<TScheduledPaymentsBlockchain>

export const SCHEDULED_PAYMENTS_BLOCKCHAINS: TScheduledPaymentsBlockchain[] = ['stellar', 'ethereum', 'neox']
