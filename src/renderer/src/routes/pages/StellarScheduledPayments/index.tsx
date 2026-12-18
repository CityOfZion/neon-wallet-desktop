import { type ComponentProps, useState } from 'react'

import type { TBSStellarName } from '@cityofzion/bs-stellar'
import { useTranslation } from 'react-i18next'
import { Location, useLocation } from 'react-router'
import { match, P } from 'ts-pattern'

import { CommonScreenActions } from '@renderer/components/CommonScreenActions'
import { Separator } from '@renderer/components/Separator'
import { Tabs } from '@renderer/components/Tabs'

import { EthereumScheduledPaymentsHelper } from '@renderer/helpers/EthereumScheduledPaymentsHelper'
import { StellarScheduledPaymentsHelper } from '@renderer/helpers/StellarScheduledPaymentsHelper'

import { useAccountsByBlockchainsSelector } from '@renderer/hooks/useAccountSelector'
import type { TEthereumScheduledPaymentsAccount } from '@renderer/hooks/useEthereumScheduledPayments'
import { useSelectedNetworkByBlockchainSelector } from '@renderer/hooks/useSettingsSelector'

import { ContentLayout } from '@renderer/layouts/ContentLayout'
import { MainLayout } from '@renderer/layouts/Main'

import TbClock from '@renderer/assets/images/tb-clock.svg?react'

import type { TStellarScheduledPaymentsPayer } from '@shared/types/hooks'
import type { TAccount } from '@shared/types/store'

import { SCHEDULED_PAYMENTS_BLOCKCHAINS, type TScheduledPaymentsAccount } from './constants'
import { EthereumScheduledPaymentsForm } from './EthereumScheduledPaymentsForm'
import { ScheduledPaymentsOverview } from './ScheduledPaymentsOverview'
import { StellarScheduledPaymentsForm } from './StellarScheduledPaymentsForm'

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
  const { accountsByBlockchains } = useAccountsByBlockchainsSelector(SCHEDULED_PAYMENTS_BLOCKCHAINS)
  const {
    networkByBlockchain: { stellar: stellarNetwork },
    networkByBlockchain,
  } = useSelectedNetworkByBlockchainSelector()

  const [tab, setTab] = useState<TTab>('new')
  const [payer, setPayer] = useState<TStellarScheduledPaymentsPayer>('smartWallet')
  const [selectedAccount, setSelectedAccount] = useState<TScheduledPaymentsAccount | undefined>(
    state?.account && SCHEDULED_PAYMENTS_BLOCKCHAINS.some(blockchain => blockchain === state.account?.blockchain)
      ? (state.account as TScheduledPaymentsAccount)
      : undefined
  )

  const account =
    selectedAccount ??
    ((accountsByBlockchains.find(account => account.type !== 'watch' && account.blockchain === 'stellar') ??
      accountsByBlockchains.find(account => account.type !== 'watch')) as TScheduledPaymentsAccount | undefined)

  const blockchain = account?.blockchain ?? 'stellar'
  const stellarAccount = blockchain === 'stellar' ? (account as TAccount<TBSStellarName> | undefined) : undefined
  const ethereumAccount =
    blockchain === 'ethereum' || blockchain === 'neox' ? (account as TEthereumScheduledPaymentsAccount) : undefined

  const isNetworkSupported = StellarScheduledPaymentsHelper.isNetworkSupported(stellarNetwork.id)
  const isEthereumNetworkSupported =
    !!ethereumAccount &&
    EthereumScheduledPaymentsHelper.isNetworkSupported(networkByBlockchain[ethereumAccount.blockchain].id)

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

        {match({ blockchain, tab })
          .with({ tab: 'schedules' }, () => <ScheduledPaymentsOverview />)
          .with({ blockchain: P.union('ethereum', 'neox'), tab: 'new' }, () => (
            <EthereumScheduledPaymentsForm
              // Remounted on another blockchain, so the form doesn't keep a token or receiver of the previous one
              key={blockchain}
              ethereumAccount={ethereumAccount}
              isNetworkSupported={isEthereumNetworkSupported}
              onSelectAccount={setSelectedAccount}
              onViewSchedules={() => setTab('schedules')}
            />
          ))
          .with({ blockchain: 'stellar', tab: 'new' }, () => (
            <StellarScheduledPaymentsForm
              stellarAccount={stellarAccount}
              isNetworkSupported={isNetworkSupported}
              payer={payer}
              onSelectAccount={setSelectedAccount}
              onSelectPayer={setPayer}
              onViewSchedules={() => setTab('schedules')}
            />
          ))
          .exhaustive()}
      </section>
    </Layout>
  )
}

export default StellarScheduledPaymentsPage
