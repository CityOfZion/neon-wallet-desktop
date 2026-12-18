import { useState } from 'react'

import { BSBigHumanAmount, type TBSToken } from '@cityofzion/blockchain-service'
import type { TBSStellarName } from '@cityofzion/bs-stellar'
import { useTranslation } from 'react-i18next'
import { match } from 'ts-pattern'

import { ActionStep } from '@renderer/components/ActionStep'
import { AlertErrorBanner } from '@renderer/components/AlertErrorBanner'
import { Button } from '@renderer/components/Button'
import { Details } from '@renderer/components/Details'
import { GreyAmountInput } from '@renderer/components/GreyAmountInput'
import { GreyTokenSelect } from '@renderer/components/GreyTokenSelect'
import { Loader } from '@renderer/components/Loader'
import { Separator } from '@renderer/components/Separator'

import { StellarScheduledPaymentsHelper } from '@renderer/helpers/StellarScheduledPaymentsHelper'
import { StellarSmartWalletHelper } from '@renderer/helpers/StellarSmartWalletHelper'
import { StringHelper } from '@renderer/helpers/StringHelper'
import { StyleHelper } from '@renderer/helpers/StyleHelper'
import { TestHelper } from '@renderer/helpers/TestHelper'

import { useBalance } from '@renderer/hooks/useBalances'
import { useConfirmAction } from '@renderer/hooks/useConfirmAction'
import {
  useStellarSmartWallet,
  useStellarSmartWalletBalancesQuery,
  useStellarSmartWalletSetupMutation,
  useStellarSmartWalletTopUpMutation,
  useStellarSmartWalletTransferMutation,
} from '@renderer/hooks/useStellarSmartWallet'

import MdOutlineAutoAwesome from '@renderer/assets/images/md-outline-auto-awesome.svg?react'
import TbDownload from '@renderer/assets/images/tb-download.svg?react'
import TbUpload from '@renderer/assets/images/tb-upload.svg?react'

import type { TAccount } from '@shared/types/store'

type TProps = {
  stellarAccount: TAccount<TBSStellarName>
  tokenByContractId: Map<string, TBSToken>
}

export const StellarSmartWalletCard = ({ stellarAccount, tokenByContractId }: TProps) => {
  const { t } = useTranslation('pages', { keyPrefix: 'stellarScheduledPayments.smartWallet' })
  const { confirmAction } = useConfirmAction()
  const {
    address,
    smartWallet,
    canOwn,
    isLoginTypeSupported,
    ownerExists,
    isAutomationReady,
    executorBalance,
    isExecutorBalanceLow,
  } = useStellarSmartWallet(stellarAccount)
  const balanceQuery = useBalance(stellarAccount)
  const tokenContractIds = [...tokenByContractId.keys()]
  const balancesQuery = useStellarSmartWalletBalancesQuery(address, tokenContractIds)
  const setupMutation = useStellarSmartWalletSetupMutation()
  const transferMutation = useStellarSmartWalletTransferMutation()
  const topUpMutation = useStellarSmartWalletTopUpMutation()

  const [selectedTokenContractId, setSelectedTokenContractId] = useState<string>()
  const [amount, setAmount] = useState('')

  const tokenContractId = selectedTokenContractId ?? tokenContractIds[0]
  const token = tokenContractId ? tokenByContractId.get(tokenContractId) : undefined
  const amountBn = new BSBigHumanAmount(amount || 0, StellarScheduledPaymentsHelper.tokenDecimals)
  const hasValidAmount = !amountBn.isNaN() && amountBn.isGreaterThan(0)
  const isTransferDisabled = !canOwn || !token || !hasValidAmount || transferMutation.isPending

  const handleSetup = async () => {
    try {
      await confirmAction({ account: stellarAccount })
    } catch {
      return
    }

    setupMutation.mutate({ stellarAccount })
  }

  const handleTransfer = async (type: 'deposit' | 'withdraw') => {
    if (!tokenContractId || isTransferDisabled) return

    try {
      await confirmAction({ account: stellarAccount })
    } catch {
      return
    }

    transferMutation.mutate(
      { stellarAccount, type, tokenContractId, amount: StellarScheduledPaymentsHelper.toRawAmount(amount) },
      { onSuccess: () => setAmount('') }
    )
  }

  const handleTopUp = async () => {
    if (!smartWallet) return

    try {
      await confirmAction({ account: stellarAccount })
    } catch {
      return
    }

    topUpMutation.mutate({ stellarAccount, smartWallet })
  }

  const handleSelectToken = (selectedToken: TBSToken) => {
    const contractId = [...tokenByContractId.entries()].find(([, value]) => value === selectedToken)?.[0]

    if (contractId) setSelectedTokenContractId(contractId)
  }

  const balances = tokenContractIds
    .map(contractId => ({
      contractId,
      token: tokenByContractId.get(contractId)!,
      rawBalance: balancesQuery.data?.balanceByTokenContractId.get(contractId) ?? '0',
    }))
    // Native XLM is always listed, other tokens only when held
    .filter(({ rawBalance }, index) => index === 0 || rawBalance !== '0')

  return (
    <div
      className="mt-2 flex w-full flex-col items-center rounded-sm bg-gray-700/60 px-3.5"
      {...TestHelper.buildTestObject('stellar-smart-wallet-card')}
    >
      <ActionStep className="px-0" title={t('title')} leftIcon={<MdOutlineAutoAwesome aria-hidden />}>
        <span className={StyleHelper.mergeStyles('text-xs text-gray-100', { 'text-neon': isAutomationReady })}>
          {isAutomationReady ? t('statuses.enabled') : t('statuses.disabled')}
        </span>
      </ActionStep>

      <Separator />

      {match({ isAutomationReady })
        .with({ isAutomationReady: false }, () => (
          <div className="flex w-full flex-col items-center gap-y-4 py-4">
            <p className="w-full text-xs text-gray-100">
              {t('setupDescription', { amount: StellarSmartWalletHelper.executorStartingBalance })}
            </p>

            {!isLoginTypeSupported && (
              <AlertErrorBanner className="w-full" message={t('unsupportedLoginTypeMessage')} />
            )}

            {ownerExists === false && <AlertErrorBanner className="w-full" message={t('accountNotFundedMessage')} />}

            <Button
              label={t('enableButtonLabel')}
              className="w-full max-w-64"
              loading={setupMutation.isPending}
              disabled={!canOwn || !isLoginTypeSupported || ownerExists !== true || setupMutation.isPending}
              leftIcon={<MdOutlineAutoAwesome aria-hidden />}
              onClick={handleSetup}
              {...TestHelper.buildTestObject('stellar-smart-wallet-enable-button')}
            />
          </div>
        ))
        .otherwise(() => (
          <div className="flex w-full flex-col py-2">
            <Details.Root>
              <Details.Body>
                <Details.Item label={t('addressLabel')} copyable={address}>
                  {StringHelper.truncateMiddle(address ?? '', 24)}
                </Details.Item>

                {balancesQuery.isLoading ? (
                  <Loader containerClassName="py-3" />
                ) : (
                  balances.map(({ contractId, token: balanceToken, rawBalance }) => (
                    <Details.Item key={contractId} label={t('balanceLabel', { symbol: balanceToken.symbol })}>
                      {StellarScheduledPaymentsHelper.formatRawAmount(rawBalance)}
                    </Details.Item>
                  ))
                )}

                <Details.Item label={t('executorBalanceLabel')}>
                  {executorBalance === undefined ? '-' : `${executorBalance} XLM`}
                </Details.Item>
              </Details.Body>
            </Details.Root>

            {isExecutorBalanceLow && (
              <div className="flex w-full flex-col items-center gap-y-2 pb-3">
                <AlertErrorBanner
                  className="w-full"
                  message={t('executorBalanceLowMessage', { amount: StellarSmartWalletHelper.executorTopUpAmount })}
                />

                <Button
                  label={t('topUpButtonLabel', { amount: StellarSmartWalletHelper.executorTopUpAmount })}
                  variant="text-slim"
                  loading={topUpMutation.isPending}
                  disabled={!canOwn || topUpMutation.isPending}
                  onClick={handleTopUp}
                  {...TestHelper.buildTestObject('stellar-smart-wallet-top-up-button')}
                />
              </div>
            )}

            <Separator />

            <ActionStep className="px-0" title={t('transferTitle')}>
              <GreyTokenSelect
                selectedToken={token}
                tokens={[...tokenByContractId.values()]}
                balance={balanceQuery.data}
                loading={balanceQuery.isLoading}
                disabled={!canOwn || transferMutation.isPending}
                onSelect={handleSelectToken}
              />
            </ActionStep>

            <ActionStep className="px-0" title={t('amountLabel')}>
              <GreyAmountInput
                aria-label={t('amountLabel')}
                value={amount}
                disabled={!canOwn || transferMutation.isPending}
                testId="stellar-smart-wallet-transfer-amount-input"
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
                {...TestHelper.buildTestObject('stellar-smart-wallet-deposit-button')}
              />

              <Button
                label={t('withdrawButtonLabel')}
                variant="text-slim"
                colorSchema="gray"
                leftIcon={<TbUpload aria-hidden />}
                loading={transferMutation.isPending && transferMutation.variables?.type === 'withdraw'}
                disabled={isTransferDisabled}
                onClick={() => handleTransfer('withdraw')}
                {...TestHelper.buildTestObject('stellar-smart-wallet-withdraw-button')}
              />
            </div>
          </div>
        ))}
    </div>
  )
}
