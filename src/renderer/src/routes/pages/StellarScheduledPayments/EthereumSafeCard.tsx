import { useState } from 'react'

import { BSBigHumanAmount, type TBSToken } from '@cityofzion/blockchain-service'
import { useTranslation } from 'react-i18next'

import { ActionStep } from '@renderer/components/ActionStep'
import { AlertErrorBanner } from '@renderer/components/AlertErrorBanner'
import { Button } from '@renderer/components/Button'
import { Details } from '@renderer/components/Details'
import { GreyAmountInput } from '@renderer/components/GreyAmountInput'
import { GreyTokenSelect } from '@renderer/components/GreyTokenSelect'
import { Loader } from '@renderer/components/Loader'
import { Separator } from '@renderer/components/Separator'

import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { EthereumScheduledPaymentsHelper } from '@renderer/helpers/EthereumScheduledPaymentsHelper'
import { StringHelper } from '@renderer/helpers/StringHelper'
import { StyleHelper } from '@renderer/helpers/StyleHelper'
import { TestHelper } from '@renderer/helpers/TestHelper'

import { useBalance } from '@renderer/hooks/useBalances'
import { useConfirmAction } from '@renderer/hooks/useConfirmAction'
import {
  type TEthereumScheduledPaymentsAccount,
  useEthereumNetwork,
  useEthereumSafe,
  useEthereumSafeBalancesQuery,
  useEthereumSafeSetupMutation,
  useEthereumSafeTransferMutation,
} from '@renderer/hooks/useEthereumScheduledPayments'

import MdOutlineAutoAwesome from '@renderer/assets/images/md-outline-auto-awesome.svg?react'
import TbDownload from '@renderer/assets/images/tb-download.svg?react'
import TbUpload from '@renderer/assets/images/tb-upload.svg?react'

type TProps = {
  ethereumAccount: TEthereumScheduledPaymentsAccount
}

export const EthereumSafeCard = ({ ethereumAccount }: TProps) => {
  const { t } = useTranslation('pages', { keyPrefix: 'stellarScheduledPayments.ethereum.safe' })
  const { confirmAction } = useConfirmAction()
  const { address, safe, canOwn, isLoginTypeSupported, isAutomationReady, executorBalance, isExecutorBalanceLow } =
    useEthereumSafe(ethereumAccount)
  const { nativeTokenSymbol, executorAmounts } = useEthereumNetwork(ethereumAccount.blockchain)
  const balanceQuery = useBalance(ethereumAccount)
  // The native token is always available, even when the account balance couldn't be loaded
  const tokens = [
    BlockchainServiceHelper.bsAggregator.blockchainServicesByName[ethereumAccount.blockchain].feeToken,
    ...(balanceQuery.data?.tokensBalances ?? [])
      .map(({ token }) => token)
      .filter(token => !EthereumScheduledPaymentsHelper.isNativeToken(token)),
  ]
  const safeBalancesQuery = useEthereumSafeBalancesQuery(
    ethereumAccount.blockchain,
    isAutomationReady ? address : undefined,
    tokens
  )
  const setupMutation = useEthereumSafeSetupMutation()
  const transferMutation = useEthereumSafeTransferMutation()

  const [selectedToken, setSelectedToken] = useState<TBSToken>()
  const [amount, setAmount] = useState('')

  const token = selectedToken ?? tokens[0]
  const amountBn = new BSBigHumanAmount(amount || 0, token?.decimals ?? 18)
  const hasValidAmount = !amountBn.isNaN() && amountBn.isGreaterThan(0)
  const isTransferDisabled = !canOwn || !token || !hasValidAmount || transferMutation.isPending

  const confirm = async () => {
    try {
      await confirmAction({ account: ethereumAccount })

      return true
    } catch {
      return false
    }
  }

  const handleSetup = async () => {
    if (await confirm()) setupMutation.mutate({ ethereumAccount })
  }

  const handleTransfer = async (type: 'deposit' | 'withdraw') => {
    if (!address || !token || isTransferDisabled || !(await confirm())) return

    transferMutation.mutate(
      {
        ethereumAccount,
        safe: { address },
        type,
        token,
        amount: EthereumScheduledPaymentsHelper.toRawAmount(amount, token.decimals),
      },
      { onSuccess: () => setAmount('') }
    )
  }

  const handleTopUp = async () => {
    if (!safe || !(await confirm())) return

    transferMutation.mutate({ ethereumAccount, safe, type: 'topUp' })
  }

  const balances = tokens
    .map(balanceToken => ({
      token: balanceToken,
      rawBalance: safeBalancesQuery.data?.get(EthereumScheduledPaymentsHelper.getTokenAddress(balanceToken)) ?? '0',
    }))
    .filter(
      ({ token: balanceToken, rawBalance }) =>
        EthereumScheduledPaymentsHelper.isNativeToken(balanceToken) || rawBalance !== '0'
    )

  return (
    <div
      className="mt-2 flex w-full flex-col items-center rounded-sm bg-gray-700/60 px-3.5"
      {...TestHelper.buildTestObject('ethereum-safe-card')}
    >
      <ActionStep className="px-0" title={t('title')} leftIcon={<MdOutlineAutoAwesome aria-hidden />}>
        <span className={StyleHelper.mergeStyles('text-xs text-gray-100', { 'text-neon': isAutomationReady })}>
          {isAutomationReady ? t('statuses.enabled') : t('statuses.disabled')}
        </span>
      </ActionStep>

      <Separator />

      {!isAutomationReady ? (
        <div className="flex w-full flex-col items-center gap-y-4 py-4">
          <p className="w-full text-xs text-gray-100">
            {t('setupDescription', { amount: executorAmounts.startingBalance, symbol: nativeTokenSymbol })}
          </p>

          {!isLoginTypeSupported && <AlertErrorBanner className="w-full" message={t('unsupportedLoginTypeMessage')} />}

          <Button
            label={t('enableButtonLabel')}
            className="w-full max-w-64"
            loading={setupMutation.isPending}
            disabled={!canOwn || !isLoginTypeSupported || !address || setupMutation.isPending}
            leftIcon={<MdOutlineAutoAwesome aria-hidden />}
            onClick={handleSetup}
            {...TestHelper.buildTestObject('ethereum-safe-enable-button')}
          />
        </div>
      ) : (
        <div className="flex w-full flex-col py-2">
          <Details.Root>
            <Details.Body>
              <Details.Item label={t('addressLabel')} copyable={address}>
                {StringHelper.truncateMiddle(address ?? '', 24)}
              </Details.Item>

              {safeBalancesQuery.isLoading ? (
                <Loader containerClassName="py-3" />
              ) : (
                balances.map(({ token: balanceToken, rawBalance }) => (
                  <Details.Item key={balanceToken.hash} label={t('balanceLabel', { symbol: balanceToken.symbol })}>
                    {EthereumScheduledPaymentsHelper.formatRawAmount(rawBalance, balanceToken.decimals)}
                  </Details.Item>
                ))
              )}

              <Details.Item label={t('executorBalanceLabel', { symbol: nativeTokenSymbol })}>
                {executorBalance === undefined ? '-' : `${executorBalance} ${nativeTokenSymbol}`}
              </Details.Item>
            </Details.Body>
          </Details.Root>

          {isExecutorBalanceLow && (
            <div className="flex w-full flex-col items-center gap-y-2 pb-3">
              <AlertErrorBanner
                className="w-full"
                message={t('executorBalanceLowMessage', {
                  amount: executorAmounts.topUpAmount,
                  symbol: nativeTokenSymbol,
                })}
              />

              <Button
                label={t('topUpButtonLabel', { amount: executorAmounts.topUpAmount, symbol: nativeTokenSymbol })}
                variant="text-slim"
                loading={transferMutation.isPending && transferMutation.variables?.type === 'topUp'}
                disabled={!canOwn || transferMutation.isPending}
                onClick={handleTopUp}
                {...TestHelper.buildTestObject('ethereum-safe-top-up-button')}
              />
            </div>
          )}

          <Separator />

          <ActionStep className="px-0" title={t('transferTitle')}>
            <GreyTokenSelect
              selectedToken={token}
              tokens={tokens}
              balance={balanceQuery.data}
              loading={balanceQuery.isLoading}
              disabled={!canOwn || transferMutation.isPending}
              onSelect={setSelectedToken}
            />
          </ActionStep>

          <ActionStep className="px-0" title={t('amountLabel')}>
            <GreyAmountInput
              aria-label={t('amountLabel')}
              value={amount}
              disabled={!canOwn || transferMutation.isPending}
              testId="ethereum-safe-transfer-amount-input"
              onChangeValue={value => setAmount(value.trim())}
            />
          </ActionStep>

          <div className="flex w-full justify-end gap-x-2 pb-3">
            <Button
              label={t('depositButtonLabel')}
              variant="text-slim"
              leftIcon={<TbDownload aria-hidden />}
              loading={transferMutation.isPending && transferMutation.variables?.type === 'deposit'}
              disabled={isTransferDisabled}
              onClick={() => handleTransfer('deposit')}
              {...TestHelper.buildTestObject('ethereum-safe-deposit-button')}
            />

            <Button
              label={t('withdrawButtonLabel')}
              variant="text-slim"
              colorSchema="gray"
              leftIcon={<TbUpload aria-hidden />}
              loading={transferMutation.isPending && transferMutation.variables?.type === 'withdraw'}
              disabled={isTransferDisabled}
              onClick={() => handleTransfer('withdraw')}
              {...TestHelper.buildTestObject('ethereum-safe-withdraw-button')}
            />
          </div>
        </div>
      )}
    </div>
  )
}
