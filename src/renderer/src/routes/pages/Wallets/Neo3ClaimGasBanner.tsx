import { Fragment, useEffect, useMemo, useRef } from 'react'

import { IBlockchainService, IBSWithClaim } from '@cityofzion/blockchain-service'
import type { TBSServiceName } from '@cityofzion/bs-multichain'
import { useTranslation } from 'react-i18next'
import { match } from 'ts-pattern'

import { BlockchainIcon } from '@renderer/components/BlockchainIcon'
import { Button } from '@renderer/components/Button'
import { Loader } from '@renderer/components/Loader'
import { TruncatedBannerText } from '@renderer/components/TruncatedBannerText'

import { LoggerHelper } from '@renderer/helpers/LoggerHelper'
import { ToastHelper } from '@renderer/helpers/ToastHelper'

import { useIsDisconnectedHardwareWalletAccountSelector } from '@renderer/hooks/useAccountSelector'
import { useBalance } from '@renderer/hooks/useBalances'
import { useUnclaimed, useUnclaimedMutation } from '@renderer/hooks/useUnclaimed'

import TbTransform from '@renderer/assets/images/tb-transform.svg?react'

import { TAccount } from '@shared/types/store'

type TProps = {
  account: TAccount
  blockchainService: IBlockchainService<TBSServiceName> & IBSWithClaim<TBSServiceName>
}

export const Neo3ClaimGasBanner = ({ account, blockchainService }: TProps) => {
  const { t } = useTranslation('components', { keyPrefix: 'neo3ClaimGasBanner' })
  const { isDisconnectedHardwareWalletAccount } = useIsDisconnectedHardwareWalletAccountSelector(account)

  // Keep latest `t` in a ref so changing the language doesn't re-run the error effect
  const tRef = useRef(t)
  tRef.current = t

  const balance = useBalance(account)

  const unclaimedQuery = useUnclaimed(account)
  const unclaimedMutation = useUnclaimedMutation()

  const feeIsLessThanBalance = useMemo(() => {
    if (!balance.data || !unclaimedQuery.data || unclaimedQuery.data.unclaimedNumber <= 0) return undefined

    const tokenBalance = balance.data.tokensBalances.find(
      tokenBalance => tokenBalance.token.symbol === blockchainService.feeToken.symbol
    )
    if (!tokenBalance) return false

    return tokenBalance.amountNumber > unclaimedQuery.data.feeNumber
  }, [balance.data, unclaimedQuery.data, blockchainService])

  const feeIsLessThanUnclaimed = unclaimedQuery.data
    ? unclaimedQuery.data.feeNumber < unclaimedQuery.data.unclaimedNumber
    : undefined

  const isWatchAccount = account.type === 'watch'
  const claimToken = blockchainService.claimService.claimToken

  useEffect(() => {
    if (!unclaimedQuery.error) return

    ToastHelper.error({ message: tRef.current('errorToGetUnclaimed') })
    LoggerHelper.error(unclaimedQuery.error, { where: 'Neo3ClaimGasBanner', operation: 'getUnclaimed' })
  }, [unclaimedQuery.error])

  return (
    <div className="bg-asphalt mb-5 flex h-13.75 w-full items-center justify-center rounded-sm text-sm">
      {unclaimedQuery.isLoading || balance.isLoading ? (
        <Loader />
      ) : (
        <div className="flex h-full w-full items-center justify-between gap-x-4 px-4">
          <div className="flex min-w-0 items-center gap-x-2">
            <div className="flex shrink-0 items-center gap-x-1.5">
              <BlockchainIcon className="text-green" blockchain={account.blockchain} />
              {claimToken.symbol}
            </div>

            {match({
              isDisconnectedHardwareWalletAccount,
              feeIsLessThanBalance,
              feeIsLessThanUnclaimed,
              unclaimedNumber: unclaimedQuery.data?.unclaimedNumber,
            })
              .with({ isDisconnectedHardwareWalletAccount: true }, () => (
                <TruncatedBannerText title={t('connectHardwareWallet', { symbol: claimToken.symbol })} />
              ))
              .with({ unclaimedNumber: 0 }, () => (
                <TruncatedBannerText title={t('youDoNotHaveUnclaimed', { symbol: claimToken.symbol })} />
              ))
              .with({ feeIsLessThanUnclaimed: false }, () => <TruncatedBannerText title={t('unclaimedLessFee')} />)
              .with({ feeIsLessThanBalance: false }, () => <TruncatedBannerText title={t('balanceLessFee')} />)
              .with({ feeIsLessThanBalance: true }, () => (
                <TruncatedBannerText
                  title={
                    isWatchAccount
                      ? t('youHaveUnclaimed', { symbol: claimToken.symbol })
                      : `${t('youHaveUnclaimed', { symbol: claimToken.symbol })} ${t('feeToClaim', {
                          fee: unclaimedQuery.data?.fee,
                          symbol: claimToken.symbol,
                        })}`
                  }
                >
                  <span className="text-gray-100">{t('youHaveUnclaimed', { symbol: claimToken.symbol })}</span>

                  {!isWatchAccount && (
                    <Fragment>
                      {` ${t('feeToClaim', {
                        fee: unclaimedQuery.data?.fee,
                        symbol: claimToken.symbol,
                      })}`}
                    </Fragment>
                  )}
                </TruncatedBannerText>
              ))
              .otherwise(() => (
                <Fragment />
              ))}
          </div>

          <div className="flex shrink-0 items-center gap-x-5">
            {!!unclaimedQuery.data?.unclaimed && unclaimedQuery.data.unclaimed !== '0' && (
              <span className="truncate">
                {t('claimAmount', {
                  amount: unclaimedQuery.data.unclaimed,
                  symbol: claimToken.symbol,
                })}
              </span>
            )}

            <Button
              label={t('buttonLabel')}
              className="w-28 max-w-28 min-w-28"
              disabled={
                isWatchAccount ||
                !feeIsLessThanBalance ||
                !feeIsLessThanUnclaimed ||
                !unclaimedQuery.data ||
                unclaimedQuery.data.unclaimedNumber <= 0
              }
              flat
              loading={unclaimedMutation.isPending}
              iconsOnEdge={false}
              leftIcon={<TbTransform aria-hidden />}
              onClick={() => unclaimedMutation.mutate(account)}
            />
          </div>
        </div>
      )}
    </div>
  )
}
