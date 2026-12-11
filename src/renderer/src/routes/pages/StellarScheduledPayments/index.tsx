import { type ComponentProps, useState } from 'react'

import type { TBSStellarName } from '@cityofzion/bs-stellar'
import { useTranslation } from 'react-i18next'
import { Location, useLocation } from 'react-router'

import { CommonScreenActions } from '@renderer/components/CommonScreenActions'
import { Separator } from '@renderer/components/Separator'
import { Tabs } from '@renderer/components/Tabs'

import { StellarScheduledPaymentsHelper } from '@renderer/helpers/StellarScheduledPaymentsHelper'

import { useAccountsByBlockchainsSelector } from '@renderer/hooks/useAccountSelector'
import { useSelectedNetworkByBlockchainSelector } from '@renderer/hooks/useSettingsSelector'

import { ContentLayout } from '@renderer/layouts/ContentLayout'
import { MainLayout } from '@renderer/layouts/Main'

import TbClock from '@renderer/assets/images/tb-clock.svg?react'

import type { TStellarScheduledPaymentsPayer } from '@shared/types/hooks'
import type { TAccount } from '@shared/types/store'

import { StellarScheduledPaymentsForm } from './StellarScheduledPaymentsForm'
import { StellarScheduledPaymentsList } from './StellarScheduledPaymentsList'

type TLocationState = {
  account?: TAccount
}

type TTab = 'new' | 'schedules'

// Same layout rule as the Send page: opened from an account it shows a back button, otherwise it's a main page
const Layout = (props: ComponentProps<'div'>) => {
  const { t } = useTranslation('pages', { keyPrefix: 'stellarScheduledPayments' })
  const { state } = useLocation() as Location<TLocationState | null>

  return state?.account ? (
    <ContentLayout
      title={t('title')}
      titleIcon={<TbClock aria-hidden />}
      rightComponent={<CommonScreenActions />}
      {...props}
    />
  ) : (
    <MainLayout heading={t('title')} rightComponent={<CommonScreenActions />} {...props} />
  )
}

const StellarScheduledPaymentsPage = () => {
  const { t } = useTranslation('pages', { keyPrefix: 'stellarScheduledPayments' })
  const { state } = useLocation() as Location<TLocationState | null>
  const { accountsByBlockchains: stellarAccounts } = useAccountsByBlockchainsSelector(['stellar'])
  const {
    networkByBlockchain: { stellar: stellarNetwork },
  } = useSelectedNetworkByBlockchainSelector()

  const [tab, setTab] = useState<TTab>('new')
  const [payer, setPayer] = useState<TStellarScheduledPaymentsPayer>('smartWallet')
  const [selectedStellarAccount, setSelectedStellarAccount] = useState<TAccount<TBSStellarName> | undefined>(
    state?.account?.blockchain === 'stellar' ? (state.account as TAccount<TBSStellarName>) : undefined
  )

  const stellarAccount =
    selectedStellarAccount ??
    (stellarAccounts.find(account => account.type !== 'watch') as TAccount<TBSStellarName> | undefined)

  const isNetworkSupported = StellarScheduledPaymentsHelper.isNetworkSupported(stellarNetwork.id)

  return (
    <Layout>
      <section className="flex min-h-0 w-full grow flex-col items-center rounded-sm bg-gray-800 px-4 text-sm">
        <Tabs.Root className="w-full" value={tab} onValueChange={value => setTab(value as TTab)}>
          <Tabs.List className="w-full">
            <Tabs.Trigger value="new" className="py-4.5">
              {t('newPaymentTabLabel')}
            </Tabs.Trigger>

            <Tabs.Trigger value="schedules" className="py-4.5" data-test-id="stellar-scheduled-payments-schedules-tab">
              {t('schedulesTabLabel')}
            </Tabs.Trigger>
          </Tabs.List>
        </Tabs.Root>

        <Separator className="-mt-px" />

        {tab === 'new' ? (
          <StellarScheduledPaymentsForm
            stellarAccount={stellarAccount}
            isNetworkSupported={isNetworkSupported}
            payer={payer}
            onSelectAccount={setSelectedStellarAccount}
            onSelectPayer={setPayer}
            onViewSchedules={() => setTab('schedules')}
          />
        ) : (
          <StellarScheduledPaymentsList
            stellarAccount={stellarAccount}
            isNetworkSupported={isNetworkSupported}
            payer={payer}
            onSelectAccount={setSelectedStellarAccount}
            onSelectPayer={setPayer}
          />
        )}
      </section>
    </Layout>
  )
}

export default StellarScheduledPaymentsPage
