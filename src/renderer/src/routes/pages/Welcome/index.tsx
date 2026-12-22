import { useEffect } from 'react'

import { useTranslation } from 'react-i18next'

import { Link } from '@renderer/components/Link'

import { TestHelper } from '@renderer/helpers/TestHelper'

import { useAppDispatch } from '@renderer/hooks/useRedux'

import { WelcomeLayout } from '@renderer/layouts/Welcome'

import GetAppImage from '@renderer/assets/images/get-app-image.svg?react'
import LedgerLogo from '@renderer/assets/images/ledger-logo.svg?react'
import NeonPageImage from '@renderer/assets/images/neon-page-image.svg?react'
import TbArrowRight from '@renderer/assets/images/tb-arrow-right.svg?react'
import WalletConnectLogo from '@renderer/assets/images/wallet-connect-logo.svg?react'

import { settingsReducerActions } from '@renderer/store/reducers/settings'
import { SharedConstantsHelper } from '@shared/helpers/SharedConstantsHelper'

import { WelcomeCard } from './WelcomeCard'

const WelcomePage = () => {
  const { t } = useTranslation('pages', { keyPrefix: 'welcome' })
  const dispatch = useAppDispatch()

  useEffect(() => {
    dispatch(settingsReducerActions.setIsFirstTime(false))
  }, [dispatch])

  return (
    <WelcomeLayout
      heading={t('title', { appName: SharedConstantsHelper.APP_NAME })}
      className="relative max-w-none px-10"
    >
      <ul className="mt-14 flex grow gap-x-12">
        <li>
          <WelcomeCard
            image={<NeonPageImage aria-hidden />}
            title={t('card1.title')}
            description={t('card1.description')}
          />
        </li>

        <li>
          <WelcomeCard
            image={<WalletConnectLogo aria-hidden />}
            title={t('card2.title')}
            description={t('card2.description')}
          />
        </li>

        <li>
          <WelcomeCard
            image={<GetAppImage aria-hidden />}
            title={t('card3.title')}
            description={t('card3.description')}
          />
        </li>

        <li>
          <WelcomeCard
            image={<LedgerLogo aria-hidden />}
            title={t('card4.title')}
            description={t('card4.description')}
          />
        </li>
      </ul>

      <div className="flex gap-x-2.5">
        <Link
          to="/login/password"
          label={t('continue')}
          variant="contained"
          className="mt-8 w-58"
          iconsOnEdge={false}
          rightIcon={<TbArrowRight aria-hidden />}
          {...TestHelper.buildTestObject('welcome-continue')}
        />
      </div>
    </WelcomeLayout>
  )
}

export default WelcomePage
