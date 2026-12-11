import { useEffect, useMemo, useState } from 'react'

import type { TBSStellarName } from '@cityofzion/bs-stellar'
import { useTranslation } from 'react-i18next'
import { match } from 'ts-pattern'

import { ActionStep } from '@renderer/components/ActionStep'
import { Banner } from '@renderer/components/Banner'
import { GreyAccountSelect } from '@renderer/components/GreyAccountSelect'

import { StellarScheduledPaymentsHelper } from '@renderer/helpers/StellarScheduledPaymentsHelper'

import {
  useStellarScheduledPaymentsAgreementsQuery,
  useStellarScheduledPaymentsHistoryQuery,
  useStellarScheduledPaymentsTokens,
} from '@renderer/hooks/useStellarScheduledPayments'
import { useStellarSmartWallet } from '@renderer/hooks/useStellarSmartWallet'

import TbWallet from '@renderer/assets/images/tb-wallet.svg?react'

import type { TStellarScheduledPaymentsPayer } from '@shared/types/hooks'
import type { TAccount } from '@shared/types/store'

import { StellarScheduledPaymentsAgreementsTable } from './StellarScheduledPaymentsAgreementsTable'
import { StellarScheduledPaymentsHistoryTable } from './StellarScheduledPaymentsHistoryTable'
import { StellarScheduledPaymentsPayerSelect } from './StellarScheduledPaymentsPayerSelect'
import { StellarSmartWalletCard } from './StellarSmartWalletCard'

type TProps = {
  stellarAccount?: TAccount<TBSStellarName>
  isNetworkSupported: boolean
  payer: TStellarScheduledPaymentsPayer
  onSelectAccount: (account: TAccount<TBSStellarName>) => void
  onSelectPayer: (payer: TStellarScheduledPaymentsPayer) => void
}

// Due payments depend on the current time, not only on contract data
const NOW_REFRESH_INTERVAL_IN_MS = 30_000

export const StellarScheduledPaymentsList = ({
  stellarAccount,
  isNetworkSupported,
  payer,
  onSelectAccount,
  onSelectPayer,
}: TProps) => {
  const { t } = useTranslation('pages', { keyPrefix: 'stellarScheduledPayments' })

  const [nowInSeconds, setNowInSeconds] = useState(() => Date.now() / 1000)

  const smartWallet = useStellarSmartWallet(stellarAccount)
  const isSmartWalletPayer = payer === 'smartWallet' && smartWallet.isNetworkSupported
  const payerAddress = isSmartWalletPayer ? smartWallet.address : stellarAccount?.address
  const isAutomatic = isSmartWalletPayer && smartWallet.isAutomationReady

  const agreementsQuery = useStellarScheduledPaymentsAgreementsQuery(payerAddress)
  const historyQuery = useStellarScheduledPaymentsHistoryQuery(payerAddress)
  const { tokenByContractId } = useStellarScheduledPaymentsTokens(stellarAccount)

  const dueCount = useMemo(
    () =>
      agreementsQuery.data?.filter(
        agreement =>
          StellarScheduledPaymentsHelper.isDue(agreement, nowInSeconds) &&
          !(isAutomatic && StellarScheduledPaymentsHelper.isAwaitingAutomaticExecution(agreement, nowInSeconds))
      ).length ?? 0,
    [agreementsQuery.data, isAutomatic, nowInSeconds]
  )

  useEffect(() => {
    const interval = setInterval(() => setNowInSeconds(Date.now() / 1000), NOW_REFRESH_INTERVAL_IN_MS)

    return () => clearInterval(interval)
  }, [])

  return (
    <div className="flex min-h-0 w-full grow flex-col gap-y-4 overflow-y-auto py-4">
      <div className="flex w-full flex-col">
        <ActionStep
          className="rounded-sm bg-gray-700/60 px-4"
          title={t('accountLabel')}
          leftIcon={<TbWallet aria-hidden />}
        >
          <GreyAccountSelect
            selectedAccount={stellarAccount}
            blockchains={['stellar']}
            accountTypes={['standard', 'hardware', 'watch']}
            disabled={!isNetworkSupported}
            onSelect={onSelectAccount}
          />
        </ActionStep>

        {smartWallet.isNetworkSupported && (
          <StellarScheduledPaymentsPayerSelect value={payer} disabled={!stellarAccount} onChange={onSelectPayer} />
        )}

        {isSmartWalletPayer && stellarAccount && (
          <StellarSmartWalletCard stellarAccount={stellarAccount} tokenByContractId={tokenByContractId} />
        )}
      </div>

      {match({ isNetworkSupported, stellarAccount })
        .with({ isNetworkSupported: false }, () => <Banner type="info" message={t('unsupportedNetworkMessage')} />)
        .when(
          ({ stellarAccount }) => !stellarAccount,
          () => <Banner type="info" message={t('selectAccountMessage')} />
        )
        .otherwise(() => (
          <>
            <Banner
              type="info"
              message={isSmartWalletPayer ? t('automaticExecutionMessage') : t('manualExecutionMessage')}
            />

            {dueCount > 0 && <Banner type="warning" message={t('duePaymentsMessage', { count: dueCount })} />}

            <StellarScheduledPaymentsAgreementsTable
              stellarAccount={stellarAccount!}
              payer={isSmartWalletPayer ? 'smartWallet' : 'account'}
              isAutomatic={isAutomatic}
              agreements={agreementsQuery.data}
              isLoading={agreementsQuery.isLoading}
              isError={agreementsQuery.isError}
              nowInSeconds={nowInSeconds}
              tokenByContractId={tokenByContractId}
            />

            <StellarScheduledPaymentsHistoryTable
              records={historyQuery.data}
              isLoading={historyQuery.isLoading}
              isError={historyQuery.isError}
              tokenByContractId={tokenByContractId}
            />
          </>
        ))}
    </div>
  )
}
