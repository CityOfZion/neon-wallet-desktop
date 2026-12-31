import { ChangeEvent, useEffect, useMemo } from 'react'

import { BSBigHumanAmount, isCalculableFee, TBSToken, TTransferIntent } from '@cityofzion/blockchain-service'
import { useTranslation } from 'react-i18next'

import { ActionStep } from '@renderer/components/ActionStep'
import { ActionStepSeparator } from '@renderer/components/ActionStepSeparator'
import { AlertErrorBanner } from '@renderer/components/AlertErrorBanner'
import { Button } from '@renderer/components/Button'
import { GreyAccountSelect } from '@renderer/components/GreyAccountSelect'
import { GreyAmountInput } from '@renderer/components/GreyAmountInput'
import { GreyTokenSelect } from '@renderer/components/GreyTokenSelect'
import { Input } from '@renderer/components/Input'
import { Separator } from '@renderer/components/Separator'
import { TransactionFeeActionStep } from '@renderer/components/TransactionFeeActionStep'

import { AccountHelper } from '@renderer/helpers/AccountHelper'
import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { CurrencyHelper } from '@renderer/helpers/CurrencyHelper'
import { LoggerHelper } from '@renderer/helpers/LoggerHelper'
import { NumberHelper } from '@renderer/helpers/NumberHelper'
import { StringHelper } from '@renderer/helpers/StringHelper'
import { ToastHelper } from '@renderer/helpers/ToastHelper'

import { useAccountsSelector, useIsDisconnectedHardwareWalletAccountSelector } from '@renderer/hooks/useAccountSelector'
import { useActions } from '@renderer/hooks/useActions'
import { useLoginSessionSelector } from '@renderer/hooks/useAuthSelector'
import { useBalance } from '@renderer/hooks/useBalances'
import { useConfirmAction } from '@renderer/hooks/useConfirmAction'
import { useDebounceFunction } from '@renderer/hooks/useDebounceFunction'
import { useModalNavigate, useModalState } from '@renderer/hooks/useModalRouter'
import { useAppDispatch } from '@renderer/hooks/useRedux'
import { useCurrencySelector } from '@renderer/hooks/useSettingsSelector'

import { SideModalLayout } from '@renderer/layouts/SideModal'

import type { TDepositActionsData } from '@renderer/routes/pages/BuyAndSellTokens'

import TbStepInto from '@renderer/assets/images/tb-step-into.svg?react'
import TbStepOut from '@renderer/assets/images/tb-step-out.svg?react'
import VscCircleFilled from '@renderer/assets/images/vsc-circle-filled.svg?react'

import { thunks } from '@renderer/store/thunks'
import { SharedAccountHelper } from '@shared/helpers/SharedAccountHelper'
import { AppError } from '@shared/helpers/SharedErrorHelper'
import type { TModalState } from '@shared/types/modal'
import { TAccount } from '@shared/types/store'

import { SellTokensDepositErrorContent } from './SellTokensDepositErrorContent'
import { SellTokensDepositSuccessContent } from './SellTokensDepositSuccessContent'

const SellTokensDepositModal = () => {
  const { t } = useTranslation('modals', { keyPrefix: 'sellTokensDeposit' })
  const { t: tCommonHardwareWallet } = useTranslation('common', { keyPrefix: 'hardwareWallet' })
  const { accounts } = useAccountsSelector()
  const { loginSessionRef } = useLoginSessionSelector()
  const { modalNavigate } = useModalNavigate()
  const { currency } = useCurrencySelector()
  const { account, depositActionsData, setDepositActionsData } = useModalState<TModalState<'sell-tokens-deposit'>>()
  const dispatch = useAppDispatch()
  const { confirmAction } = useConfirmAction()
  const debounceAddress = useDebounceFunction()
  const debounceAmount = useDebounceFunction()

  const { actionData, actionState, setData, setError, clearErrors, handleAct, reset } = useActions<TDepositActionsData>(
    depositActionsData || {
      amount: '',
      isAmountLoading: false,
      address: '',
      account,
      isFeeLoading: false,
    }
  )

  const selectedAccount = useMemo(
    () => (actionData.account ? accounts.find(SharedAccountHelper.predicate(actionData.account)) : undefined),
    [accounts, actionData.account]
  )

  const { isDisconnectedHardwareWalletAccount } = useIsDisconnectedHardwareWalletAccountSelector(selectedAccount)

  const { data: balanceData, isLoading: isBalanceLoading } = useBalance(actionData.account)

  const service = useMemo(
    () =>
      actionData?.account
        ? BlockchainServiceHelper.bsAggregator.blockchainServicesByNameRecord[actionData.account.blockchain]
        : undefined,
    [actionData.account]
  )

  const isServiceCalculableFee = service ? isCalculableFee(service) : false
  const isRecipientDisabled = !actionData.account

  const isInvalidForm =
    !service ||
    isBalanceLoading ||
    isRecipientDisabled ||
    !actionData.address ||
    !actionData.amount ||
    !actionData.token

  const isDisabled =
    !balanceData ||
    !selectedAccount ||
    actionState.isActing ||
    !actionState.isValid ||
    actionData.isFeeLoading ||
    actionData.isAmountLoading ||
    Object.values(actionState.errors || {}).length > 0 ||
    isInvalidForm ||
    (isServiceCalculableFee && !actionData.fee)

  const getServiceTransferParams = async () => {
    const { address, isAmountLoading } = actionData
    const token = actionData.token?.token
    const amount = actionData.amount
    const encryptedPassword = loginSessionRef.current?.encryptedPassword

    if (!encryptedPassword || isInvalidForm || !selectedAccount || isAmountLoading || !amount || !token) return

    const intent: TTransferIntent = {
      amount,
      receiverAddress: address,
      token,
    }

    const serviceAccount = await AccountHelper.getServiceAccount(selectedAccount)

    return {
      serviceAccount,
      intent,
      address,
      amount,
      token,
    }
  }

  const handleOnClose = () => {
    setDepositActionsData({ ...actionData, fee: undefined, isFeeLoading: false, isAmountLoading: false })
  }

  const handleChangeAccount = (account: TAccount) => {
    setData({
      account,
      ...(account.blockchain !== actionData.account?.blockchain ? { token: undefined, amount: '' } : {}),
    })
  }

  const handleChangeAmount = (amount: string) => {
    amount = amount.trim()

    const isAmountLoading = !!amount

    setData({ amount, isAmountLoading })

    debounceAmount(() => {
      if (!isAmountLoading) return

      setData({
        amount: new BSBigHumanAmount(amount, actionData.token?.token?.decimals).toFormatted(),
        isAmountLoading: false,
      })
    })
  }

  const handleChangeAddress = (event: ChangeEvent<HTMLInputElement>) => {
    const address = StringHelper.removeSpecialCharacters(event.target.value, { allowSpaces: false })

    setData({ address })
  }

  const handleChangeToken = (token: TBSToken) => {
    if (!service) return

    const tokenBalance = balanceData?.tokensBalances?.find(tokenBalance =>
      service.tokenService.predicateByHash(token, tokenBalance.token)
    )

    setData({ token: tokenBalance, amount: '' })
  }

  const handleSubmit = async () => {
    if (isDisabled) return

    const transferParams = await getServiceTransferParams()
    if (!transferParams) return

    try {
      await confirmAction({ account: selectedAccount })

      const { serviceAccount, intent } = transferParams

      const [pendingTransaction] = await service.transfer({
        senderAccount: serviceAccount,
        intents: [intent],
      })

      const notificationPrefix = 'modals:sellTokensDeposit'
      const notificationSuccessPrefix = `${notificationPrefix}.successNotification`
      const notificationFailurePrefix = `${notificationPrefix}.failureNotification`

      dispatch(
        thunks.waitPendingTransaction({
          pendingTransaction,
          successNotification: {
            title: `${notificationSuccessPrefix}.title`,
            previewBody: `${notificationSuccessPrefix}.previewBody`,
          },
          failureNotification: {
            title: `${notificationFailurePrefix}.title`,
            previewBody: `${notificationFailurePrefix}.previewBody`,
          },
        })
      )

      modalNavigate('success', {
        replace: true,
        state: {
          heading: t('title'),
          subtitle: t('success.subtitle'),
          headingIcon: <TbStepInto aria-hidden />,
          content: <SellTokensDepositSuccessContent transaction={pendingTransaction} />,
        },
      })
    } catch (error) {
      LoggerHelper.sentry(error, { where: 'SellTokensDeposit', operation: 'submitDeposit' })

      const appError = AppError.wrap(error, null)

      if (appError.fromAppError) {
        ToastHelper.error({ message: appError.displayMessage })
        return
      }

      modalNavigate('error', {
        replace: true,
        state: {
          heading: t('title'),
          subtitle: t('error.subtitle'),
          headingIcon: <TbStepInto aria-hidden />,
          content: <SellTokensDepositErrorContent errorMessage={appError.displayMessage} />,
        },
      })
    } finally {
      reset()
      setDepositActionsData(null)
    }
  }

  useEffect(() => {
    debounceAddress(() => {
      if (!actionData.address || !actionData.account || !service || service.validateAddress(actionData.address)) {
        clearErrors('address')

        return
      }

      setError('address', t('messages.invalidAddress'))
    })

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actionData.address, actionData.account])

  useEffect(() => {
    if (isBalanceLoading) return

    const handleCalculateFee = async () => {
      try {
        if (
          !balanceData ||
          !isServiceCalculableFee ||
          actionData.isAmountLoading ||
          isInvalidForm ||
          !isCalculableFee(service)
        ) {
          setData({ fee: undefined })
          return
        }

        const transferParams = await getServiceTransferParams()
        if (!transferParams) {
          setData({ fee: undefined })
          return
        }

        setData({ isFeeLoading: true })

        const { intent } = transferParams

        const fee = await service.calculateTransferFee({
          senderAccount: transferParams.serviceAccount,
          intents: [intent],
        })

        setData({ fee })

        const amountBn = new BSBigHumanAmount(intent.amount, intent.token.decimals)
        let feeTotalBn = new BSBigHumanAmount(fee, service.feeToken.decimals)

        if (service.tokenService.predicateByHash(service.feeToken, intent.token.hash)) {
          feeTotalBn = feeTotalBn.plus(amountBn)
        }

        const feeTokenAmount =
          balanceData?.tokensBalances?.find(({ token }) =>
            service.tokenService.predicateByHash(service.feeToken, token)
          )?.amount || '0'

        if (amountBn.isZero() || amountBn.isNegative()) {
          setError('amount', t('messages.invalidAmount'))
        } else if (
          amountBn.isGreaterThan(actionData?.token?.amount || '0') ||
          feeTotalBn.isGreaterThan(feeTokenAmount)
        ) {
          setError('amount', t('messages.insufficientFunds'))
        } else {
          clearErrors(['fee', 'amount'])
        }
      } catch (error) {
        LoggerHelper.error(error, { where: 'SellTokensDeposit', operation: 'calculateDepositFee' })

        const appError = AppError.wrap(error, t('messages.feeError'))

        ToastHelper.error({
          id: 'sell-tokens-deposit-calculate-fee-error',
          message: isDisconnectedHardwareWalletAccount
            ? tCommonHardwareWallet('errors.hardwareWalletIsNotConnectOrUnlocked')
            : appError.displayMessage,
        })

        setError('fee', appError.displayMessage)
        setData({ fee: undefined })
      } finally {
        setData({ isFeeLoading: false })
      }
    }

    handleCalculateFee()

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selectedAccount,
    actionData.amount,
    actionData.isAmountLoading,
    actionData.address,
    actionData.token,
    balanceData,
  ])

  return (
    <SideModalLayout
      heading={t('title')}
      headingIcon={<TbStepInto aria-hidden />}
      contentClassName="flex flex-col overflow-y-auto"
      onErase={handleOnClose}
      size="lg"
    >
      <p className="mb-6 font-semibold">{t('description')}</p>

      <p className="mb-6">{t('observation')}</p>

      <Separator />

      <form className="mt-6 flex flex-col" onSubmit={handleAct(handleSubmit)}>
        <h3 className="mb-4 font-bold text-gray-300 uppercase">{t('form.title')}</h3>

        <ActionStep
          title={t('form.source.label')}
          className="rounded-sm bg-gray-700/60 px-4"
          titleClassName="font-semibold"
          leftIcon={<TbStepOut aria-hidden />}
        >
          <GreyAccountSelect
            selectedAccount={actionData.account}
            triggerClassName="text-sm"
            onSelect={handleChangeAccount}
          />
        </ActionStep>

        <ActionStepSeparator className="bg-gray-700/60" />

        <div className="relative mt-2 flex w-full flex-col gap-3">
          <div className="w-full rounded-sm bg-gray-800">
            <div className="flex w-full flex-col items-center rounded-sm bg-gray-700/60 px-4">
              <ActionStep
                title={t('form.receive.label')}
                titleClassName="font-semibold"
                leftIcon={<TbStepInto aria-hidden />}
              />

              <Separator />

              <ActionStep
                title={t('form.token.label')}
                titleClassName="text-xs"
                leftIcon={<VscCircleFilled aria-hidden className="size-2 text-gray-300" />}
              >
                <GreyTokenSelect
                  selectedToken={actionData.token?.token}
                  tokens={balanceData?.tokensBalances?.map(tokenBalance => tokenBalance.token) || []}
                  balance={balanceData}
                  loading={isBalanceLoading}
                  disabled={isRecipientDisabled}
                  onSelect={handleChangeToken}
                />
              </ActionStep>

              <Separator />

              <ActionStep
                title={t('form.address.label')}
                className="whitespace-nowrap"
                titleClassName="text-xs"
                leftIcon={<VscCircleFilled aria-hidden className="size-2 text-gray-300" />}
              >
                <Input
                  aria-label={t('form.address.label')}
                  placeholder={t('form.address.placeholder')}
                  className="w-full"
                  compacted
                  pastable
                  value={actionData.address || ''}
                  maxLength={200}
                  disabled={isRecipientDisabled}
                  errorMessage={actionState.errors.address}
                  onChange={handleChangeAddress}
                />
              </ActionStep>

              <Separator />

              <ActionStep
                title={t('form.amount.label')}
                titleClassName="text-xs"
                leftIcon={<VscCircleFilled aria-hidden className="size-2 text-gray-300" />}
                footer={
                  <div className="flex w-full justify-between text-xs text-gray-100 italic">
                    <p>{t('labels.fiat', { currencyLabel: currency.label })}</p>

                    <p>
                      {CurrencyHelper.format(
                        actionData.amount && actionData.token
                          ? NumberHelper.number(actionData.amount) * actionData.token.exchangeConvertedPrice
                          : 0,
                        { currency, maximumFractionDigits: 6 }
                      )}
                    </p>
                  </div>
                }
              >
                <GreyAmountInput
                  aria-label={t('form.amount.label')}
                  value={actionData.amount}
                  maxLength={18}
                  disabled={isRecipientDisabled || !actionData.token}
                  onChangeValue={handleChangeAmount}
                />
              </ActionStep>
            </div>
          </div>
        </div>

        {(!service || isServiceCalculableFee) && (
          <TransactionFeeActionStep
            title={t('labels.fee')}
            className="font-normal"
            titleClassName="text-sm font-semibold"
            fiatClassName="text-gray-300"
            fee={actionData.fee || '0'}
            isCalculatingFee={actionData.isFeeLoading}
            service={service}
          />
        )}

        {(actionState.errors.fee || actionState.errors.amount || actionState.errors.account) && (
          <AlertErrorBanner
            className="mt-2 w-full"
            message={(actionState.errors.fee || actionState.errors.amount || actionState.errors.account)!}
          />
        )}

        <Button
          label={t('buttons.submit')}
          className="mx-auto mt-12 w-full max-w-72"
          iconsOnEdge={false}
          flat
          type="submit"
          loading={actionState.isActing}
          disabled={isDisabled}
          leftIcon={<TbStepOut aria-hidden />}
        />
      </form>
    </SideModalLayout>
  )
}

export default SellTokensDepositModal
