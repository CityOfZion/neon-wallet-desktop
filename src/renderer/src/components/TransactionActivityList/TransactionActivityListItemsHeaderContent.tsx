import React, { MouseEvent } from 'react'

import { BSBigHumanAmount, hasNeo3NeoXBridge } from '@cityofzion/blockchain-service'
import type { TSwapApiOrderSummary } from '@cityofzion/bs-multichain'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@renderer/components/IconButton'

import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { ClipboardHelper } from '@renderer/helpers/ClipboardHelper'
import { DateHelper } from '@renderer/helpers/DateHelper'
import { StringHelper } from '@renderer/helpers/StringHelper'

import { useAccountsMapSelector } from '@renderer/hooks/useAccountSelector'
import { useModalNavigate } from '@renderer/hooks/useModalRouter'
import { useLanguageSelector } from '@renderer/hooks/useSettingsSelector'

import MdOutlineContentCopy from '@renderer/assets/images/md-outline-content-copy.svg?react'
import TbBell from '@renderer/assets/images/tb-bell.svg?react'
import TbCashBanknote from '@renderer/assets/images/tb-cash-banknote.svg?react'
import TbChevronRight from '@renderer/assets/images/tb-chevron-right.svg?react'
import TbClock from '@renderer/assets/images/tb-clock.svg?react'
import TbCodeCircle from '@renderer/assets/images/tb-code-circle.svg?react'
import TbCoin from '@renderer/assets/images/tb-coin.svg?react'
import TbCube from '@renderer/assets/images/tb-cube.svg?react'
import TbMug from '@renderer/assets/images/tb-mug.svg?react'
import TbReplace2 from '@renderer/assets/images/tb-replace-2.svg?react'
import TbTransform from '@renderer/assets/images/tb-transform.svg?react'

import { SharedAccountHelper } from '@shared/helpers/SharedAccountHelper'
import type { TUseTransactionsTransaction } from '@shared/types/hooks'

import { TransactionActivityListItemsHeaderContentDetails } from './TransactionActivityListItemsHeaderContentDetails'
import { TransactionActivityListTooltip } from './TransactionActivityListTooltip'

type TProps = {
  transaction: TUseTransactionsTransaction
  swapOrders: TSwapApiOrderSummary[]
}

export const TransactionActivityListItemsHeaderContent = ({ transaction, swapOrders }: TProps) => {
  const { t } = useTranslation('components', { keyPrefix: 'transactionActivityList.items' })
  const { t: tCommonGeneral } = useTranslation('common', { keyPrefix: 'general' })
  const { modalNavigate } = useModalNavigate()
  const { language } = useLanguageSelector()
  const { accountsMap } = useAccountsMapSelector()

  const service = BlockchainServiceHelper.bsAggregator.blockchainServicesByName[transaction.blockchain]

  const bridgeData = hasNeo3NeoXBridge(service)
    ? service.neo3NeoXBridgeService.getTransactionData(transaction)
    : undefined

  const networkFeeBn = new BSBigHumanAmount(transaction.networkFeeAmount)
  const systemFeeBn = new BSBigHumanAmount(transaction.systemFeeAmount)

  const swapOrder = swapOrders.find(({ sourceTxHash }) => sourceTxHash && sourceTxHash === transaction.txId)

  const handleCancelBubbleEvent = (event: MouseEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
  }

  const handleGoToSwapDetails = () => {
    if (!swapOrder) return
    modalNavigate('swap-details', { state: { orderId: swapOrder.orderId } })
  }

  const handleGoToBridgeNeo3NeoXDetails = () => {
    if (!bridgeData || !hasNeo3NeoXBridge(service)) return

    const toService =
      BlockchainServiceHelper.bsAggregator.blockchainServicesByName[service.name === 'neo3' ? 'neox' : 'neo3']

    const tokenToReceive = toService.neo3NeoXBridgeService.getTokenByMultichainId(
      bridgeData.neo3NeoxBridge.tokenToUse.multichainId
    )
    if (!tokenToReceive) return

    const accountToUse = transaction.relatedAddress
      ? accountsMap.get(
          SharedAccountHelper.buildAccountKey({
            address: transaction.relatedAddress,
            blockchain: transaction.blockchain,
          })
        )
      : undefined

    if (!accountToUse) return

    modalNavigate('neo3-neox-bridge-details', {
      state: {
        tokenToUse: bridgeData.neo3NeoxBridge.tokenToUse,
        tokenToReceive,
        accountToUse,
        addressToReceive: bridgeData.neo3NeoxBridge.receiverAddress,
        amountToUse: bridgeData.neo3NeoxBridge.amount,
        amountToReceive: bridgeData.neo3NeoxBridge.amount,
        transactionHash: transaction.txId,
        confirmed: true,
      },
    })
  }

  const handleKeyDownWrapper = (callback: () => void) => {
    return ({ code }: React.KeyboardEvent<HTMLDivElement>) => {
      if (code !== 'Space' && code !== 'Enter') return

      callback()
    }
  }

  const handleCopyTxId = () => {
    ClipboardHelper.write(transaction.txId)
  }

  return (
    <div className="bg-asphalt @container flex size-full min-w-0 items-center justify-between gap-x-2 rounded-sm px-1">
      <div
        className="flex min-w-0 items-center gap-x-2 overflow-hidden whitespace-nowrap"
        onClick={handleCancelBubbleEvent}
      >
        <TransactionActivityListItemsHeaderContentDetails
          label={DateHelper.formatLocalized(transaction.date, { format: 'Pp', language })}
          data={DateHelper.formatLocalized(transaction.date, { format: 'p', language })}
          icon={<TbClock aria-hidden />}
        />

        {typeof transaction.notificationCount === 'number' && (
          <TransactionActivityListItemsHeaderContentDetails
            className="hidden @2xl:flex"
            label={t('notificationCountLabel', { notificationCount: transaction.notificationCount })}
            data={transaction.notificationCount}
            icon={<TbBell aria-hidden />}
          />
        )}

        {typeof transaction.invocationCount === 'number' && (
          <TransactionActivityListItemsHeaderContentDetails
            className="hidden @2xl:flex"
            label={t('invocationCountLabel', { invocationCount: transaction.invocationCount })}
            data={transaction.invocationCount}
            icon={<TbCodeCircle aria-hidden />}
          />
        )}

        {typeof transaction.block === 'number' && (
          <TransactionActivityListItemsHeaderContentDetails
            label={t('blockLabel', { block: transaction.block })}
            data={StringHelper.truncateMiddle(transaction.block.toString(), 10)}
            icon={<TbCube aria-hidden />}
          />
        )}

        {networkFeeBn.isGreaterThan('0') && (
          <TransactionActivityListItemsHeaderContentDetails
            className="hidden @xl:flex"
            data={
              <div className="flex items-center whitespace-nowrap">
                <TransactionActivityListTooltip
                  data={t('networkFeeAmountLabel', { networkFeeAmount: transaction.networkFeeAmount })}
                >
                  <span className="text-white">{StringHelper.truncate(transaction.networkFeeAmount!, 12)}</span>
                </TransactionActivityListTooltip>

                {systemFeeBn.isGreaterThan('0') && (
                  <TransactionActivityListTooltip
                    data={t('systemFeeAmountLabel', { systemFeeAmount: transaction.systemFeeAmount })}
                  >
                    <span className="whitespace-break-spaces text-gray-100">{` | ${StringHelper.truncate(transaction.systemFeeAmount!, 12)}`}</span>
                  </TransactionActivityListTooltip>
                )}
              </div>
            }
            icon={<TbCoin aria-hidden />}
          />
        )}

        {transaction.view === 'utxo' && (
          <TransactionActivityListItemsHeaderContentDetails
            label={t('totalAmountLabel', { totalAmount: transaction.totalAmount })}
            data={StringHelper.truncate(transaction.totalAmount, 12)}
            icon={<TbCashBanknote aria-hidden />}
          />
        )}

        {transaction.isPending && (
          <TransactionActivityListItemsHeaderContentDetails
            className="animate-pulse"
            data={
              <TransactionActivityListTooltip data={t('pendingTooltipLabel')}>
                <span className="text-orange">{t('pendingDataLabel')}</span>
              </TransactionActivityListTooltip>
            }
            icon={<TbMug aria-hidden className="text-orange" />}
          />
        )}
      </div>

      <div className="flex shrink-0 items-center gap-x-2 whitespace-nowrap">
        {(swapOrder || bridgeData) && (
          <div className="flex items-center gap-x-2" onClick={handleCancelBubbleEvent}>
            {swapOrder && (
              <TransactionActivityListItemsHeaderContentDetails
                role="button"
                tabIndex={0}
                className="hover:opacity-90 focus:opacity-90 active:opacity-80"
                data={<p className="text-blue">{tCommonGeneral('swap')}</p>}
                icon={<TbTransform aria-hidden className="text-blue" />}
                onKeyDown={handleKeyDownWrapper(handleGoToSwapDetails)}
                onClick={handleGoToSwapDetails}
              />
            )}

            {bridgeData && (
              <TransactionActivityListItemsHeaderContentDetails
                role="button"
                tabIndex={0}
                className="border-neon h-6 max-h-6 min-h-6 rounded-sm border px-1.5 py-0 hover:opacity-90 focus:opacity-90 active:opacity-80"
                data={<p className="text-neon">{tCommonGeneral('bridgeNeo3NeoX')}</p>}
                icon={<TbReplace2 aria-hidden className="text-neon" />}
                onKeyDown={handleKeyDownWrapper(handleGoToBridgeNeo3NeoXDetails)}
                onClick={handleGoToBridgeNeo3NeoXDetails}
              />
            )}
          </div>
        )}

        <div className="flex items-center gap-x-1 text-gray-300" onClick={handleCancelBubbleEvent}>
          <TransactionActivityListTooltip data={t('txIdTooltipLabel', { txId: transaction.txId })}>
            <span>
              {t('txIdLabel')} <span className="text-gray-100">{StringHelper.truncateStart(transaction.txId, 8)}</span>
            </span>
          </TransactionActivityListTooltip>

          <TransactionActivityListTooltip data={t('copyTxIdLabel')}>
            <IconButton
              aria-label={t('copyTxIdLabel')}
              size="xs"
              compacted
              icon={<MdOutlineContentCopy aria-hidden className="text-neon" />}
              onClick={handleCopyTxId}
            />
          </TransactionActivityListTooltip>
        </div>

        {!!transaction.txIdUrl && (
          <TbChevronRight aria-hidden className="text-neon max-size-4 min-size-4 -ml-1 size-4" />
        )}
      </div>
    </div>
  )
}
