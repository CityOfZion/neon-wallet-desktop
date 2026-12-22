import { useMemo } from 'react'

import type { TBSStellarName } from '@cityofzion/bs-stellar'
import { useTranslation } from 'react-i18next'

import { BlockchainIcon } from '@renderer/components/BlockchainIcon'
import { Button } from '@renderer/components/Button'
import { TruncatedBannerText } from '@renderer/components/TruncatedBannerText'

import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { ConstantsHelper } from '@renderer/helpers/ConstantsHelper'
import { StringHelper } from '@renderer/helpers/StringHelper'

import { useIsDisconnectedHardwareWalletAccountSelector } from '@renderer/hooks/useAccountSelector'
import { useModalNavigate } from '@renderer/hooks/useModalRouter'
import { useLanguageSelector, useSelectedNetworkByBlockchainSelector } from '@renderer/hooks/useSettingsSelector'
import { useStellarTrustlinesQuery } from '@renderer/hooks/useStellarTruslines'

import TbShieldCheck from '@renderer/assets/images/tb-shield-check.svg?react'

import { TAccount } from '@shared/types/store'

type TProps = {
  account: TAccount<TBSStellarName>
}

export const StellarTrustlinesBanner = ({ account }: TProps) => {
  const { t } = useTranslation('pages', { keyPrefix: 'wallets.stellarTrustlinesBanner' })
  const { language } = useLanguageSelector()
  const { modalNavigateWrapper } = useModalNavigate()
  const { isDisconnectedHardwareWalletAccount } = useIsDisconnectedHardwareWalletAccountSelector(account)

  const {
    networkByBlockchain: { stellar: stellarNetwork },
  } = useSelectedNetworkByBlockchainSelector()

  const trustlinesQuery = useStellarTrustlinesQuery(account)

  const missingTokens = useMemo(() => {
    const recommendedTokens = ConstantsHelper.stellarRecommendedTrustlineTokensByNetworkType[stellarNetwork.type]
    if (!recommendedTokens || !trustlinesQuery.data) return []

    const service = BlockchainServiceHelper.bsAggregator.blockchainServicesByName.stellar

    return recommendedTokens.filter(
      recommendedToken =>
        !trustlinesQuery.data.some(trustline => service.tokenService.predicateByHash(trustline.token, recommendedToken))
    )
  }, [stellarNetwork.type, trustlinesQuery.data])

  if (missingTokens.length === 0) return null

  const isWatchAccount = account.type === 'watch'

  const symbols = StringHelper.formatList(
    missingTokens.map(token => token.symbol),
    { language }
  )

  const message = isDisconnectedHardwareWalletAccount
    ? t('connectHardwareWalletMessage', { symbols, count: missingTokens.length })
    : t('message', { symbols, count: missingTokens.length })

  return (
    <div className="bg-asphalt mb-5 flex h-13.75 w-full items-center justify-between gap-x-4 rounded-sm px-4 text-sm">
      <div className="flex min-w-0 items-center gap-x-2">
        <BlockchainIcon className="text-yellow shrink-0" blockchain={account.blockchain} />
        <TruncatedBannerText title={message} />
      </div>

      <div className="flex shrink-0 items-center gap-x-2">
        {missingTokens.map(token => (
          <Button
            key={token.hash}
            label={t('addButtonLabel', { symbol: token.symbol })}
            flat
            disabled={isWatchAccount}
            iconsOnEdge={false}
            leftIcon={<TbShieldCheck aria-hidden />}
            onClick={modalNavigateWrapper('stellar-persist-trustlines', { state: { stellarAccount: account, token } })}
          />
        ))}
      </div>
    </div>
  )
}
