import { useEffect, useMemo, useRef } from 'react'

import {
  BSBigHumanAmount,
  BSBigNumber,
  BSError,
  hasMemo,
  isCalculableFee,
  TTransferIntent,
} from '@cityofzion/blockchain-service'
import lte from 'lodash/lte'
import { AnimatePresence, motion } from 'motion/react'
import { useTranslation } from 'react-i18next'

import { ActionStep } from '@renderer/components/ActionStep'
import { ActionStepSeparator } from '@renderer/components/ActionStepSeparator'
import { AlertErrorBanner } from '@renderer/components/AlertErrorBanner'
import { Banner } from '@renderer/components/Banner'
import { Button } from '@renderer/components/Button'
import { GreyAccountSelect } from '@renderer/components/GreyAccountSelect'
import { Separator } from '@renderer/components/Separator'
import { TransactionFeeActionStep } from '@renderer/components/TransactionFeeActionStep'
import { TransactionMemoActionStep, TTransactionMemo } from '@renderer/components/TransactionMemoActionStep'

import { AccountHelper } from '@renderer/helpers/AccountHelper'
import { AnalyticsHelper } from '@renderer/helpers/AnalyticsHelper'
import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { ConstantsHelper } from '@renderer/helpers/ConstantsHelper'
import { ExchangeHelper } from '@renderer/helpers/ExchangeHelper'
import { LoggerHelper } from '@renderer/helpers/LoggerHelper'
import { ToastHelper } from '@renderer/helpers/ToastHelper'
import { UtilsHelper } from '@renderer/helpers/UtilsHelper'

import { useAccountsSelector, useIsDisconnectedHardwareWalletAccountSelector } from '@renderer/hooks/useAccountSelector'
import { useActions } from '@renderer/hooks/useActions'
import { useLoginSessionSelector } from '@renderer/hooks/useAuthSelector'
import { useBalance } from '@renderer/hooks/useBalances'
import { useConfirmAction } from '@renderer/hooks/useConfirmAction'
import { useExchange } from '@renderer/hooks/useExchange'
import { useModalNavigate } from '@renderer/hooks/useModalRouter'
import { useAppDispatch } from '@renderer/hooks/useRedux'
import { useSelectedNetworkByBlockchainSelector } from '@renderer/hooks/useSettingsSelector'

import { SendTip } from '@renderer/routes/pages/Send/SendTip'

import MdArrowForward from '@renderer/assets/images/md-arrow-forward.svg?react'
import TbPlus from '@renderer/assets/images/tb-plus.svg?react'
import TbStepOut from '@renderer/assets/images/tb-step-out.svg?react'

import { thunks } from '@renderer/store/thunks'
import { SharedAccountHelper } from '@shared/helpers/SharedAccountHelper'
import { AppError } from '@shared/helpers/SharedErrorHelper'
import { TAccount } from '@shared/types/store'

import { SendErrorModalContent } from './SendErrorModalContent'
import { SendRecipient, TSendRecipient } from './SendRecipient'
import { SendSuccessModalContent } from './SendSuccessModalContent'

type TActionsData = {
  selectedAccount?: TAccount
  recipients: TSendRecipient[]
  fee?: string
  isCalculatingFee: boolean
  isLoadingMaxAmount?: boolean
  maxAmountRecipientId?: string
  isTipChecked: boolean
  isTipDisabled: boolean
  tipAmountBn?: BSBigNumber
  tipCustomAmountBn?: BSBigNumber
  tipFiatPriceBn?: BSBigNumber
  tipError?: string
  memo?: TTransactionMemo
}

type TProps = {
  account?: TAccount
  recipientAddress?: string
}

export const SendPageContent = ({ account, recipientAddress }: TProps) => {
  const { t } = useTranslation('pages', { keyPrefix: 'send' })
  const { t: tCommon } = useTranslation('common')
  const { networkByBlockchain } = useSelectedNetworkByBlockchainSelector()
  const { accounts } = useAccountsSelector()
  const { loginSessionRef } = useLoginSessionSelector()
  const { modalNavigate } = useModalNavigate()
  const { confirmAction } = useConfirmAction()
  const dispatch = useAppDispatch()

  const currentRecipientAddress = useRef(recipientAddress)
  const isDisabledMaxAmountRef = useRef(false)

  const { actionData, actionState, setData, setError, clearErrors, handleAct, reset } = useActions<TActionsData>({
    selectedAccount: undefined,
    recipients: [],
    isCalculatingFee: false,
    fee: undefined,
    isTipChecked: false,
    isTipDisabled: true,
  })

  const selectedAccount = useMemo(
    () =>
      actionData.selectedAccount ? accounts.find(SharedAccountHelper.predicate(actionData.selectedAccount)) : undefined,
    [accounts, actionData.selectedAccount]
  )

  const { isDisconnectedHardwareWalletAccount } = useIsDisconnectedHardwareWalletAccountSelector(selectedAccount)

  const balanceQuery = useBalance(actionData.selectedAccount)

  const service = useMemo(
    () =>
      actionData.selectedAccount
        ? BlockchainServiceHelper.bsAggregator.blockchainServicesByNameRecord[actionData.selectedAccount.blockchain]
        : undefined,
    [actionData.selectedAccount]
  )

  const tipConfig = useMemo(
    () => (service?.name ? ConstantsHelper.tipConfigByBlockchain.get(service.name) : undefined),
    [service]
  )

  const exchangeQuery = useExchange(
    service && tipConfig ? [{ blockchain: service.name, tokens: [tipConfig.token] }] : []
  )

  const isMainnetNetwork = service ? networkByBlockchain[service.name].type === 'mainnet' : false
  const isFeeInvalid = service ? isCalculableFee(service) && (!actionData.fee || !!actionState.errors.fee) : false
  const isCalculatingMaxAmount = isDisabledMaxAmountRef.current || actionData.isLoadingMaxAmount
  const isCalculatingForm = isCalculatingMaxAmount || actionData.isCalculatingFee
  const isAccountDisabled = !actionData.selectedAccount || isCalculatingForm
  const isAmountsLoading = actionData.recipients.some(recipient => !!recipient.isAmountLoading)
  const isMultiTransfer = actionData.recipients.length > 1

  const isSubmitDisabled =
    !actionState.isValid ||
    actionState.isActing ||
    !selectedAccount ||
    !!actionState.errors.recipients ||
    !service ||
    isCalculatingForm ||
    isFeeInvalid ||
    !!actionData.tipError ||
    (!!actionData.memo && !actionData.memo.isReady) ||
    !!actionState.errors.memo

  const tipAmount = actionData.tipAmountBn?.toFixed()

  const errorBannerMessage = actionData.tipError || actionState.errors.fee || actionState.errors.selectedAccount

  const getSendFields = async () => {
    if (
      !loginSessionRef.current ||
      !selectedAccount?.encryptedKey ||
      !service ||
      actionState.errors.recipients !== undefined ||
      !actionState.changed.recipients ||
      isAmountsLoading
    )
      return

    const intents: TTransferIntent[] = actionData.recipients.map(recipient => ({
      amount: recipient.amount!,
      receiverAddress: recipient.address!,
      token: recipient.token!.token,
    }))

    const { isTipChecked, isTipDisabled, tipAmountBn, tipFiatPriceBn, tipError } = actionData

    if (isTipChecked && !isTipDisabled && !tipError && tipAmountBn && tipFiatPriceBn && tipConfig) {
      intents.push({
        amount: tipAmountBn.toFixed(),
        receiverAddress: tipConfig.address,
        token: tipConfig.token,
      })
    }

    const serviceAccount = await AccountHelper.getServiceAccount(selectedAccount)
    const memo = hasMemo(service) ? actionData.memo?.value : undefined

    return {
      service,
      serviceAccount,
      selectedAccount,
      intents,
      memo,
    }
  }

  const handleSetRecipients = (setRecipients: (prevRecipients: TSendRecipient[]) => TSendRecipient[]) => {
    handleToggleTip(false)

    let recipients: TSendRecipient[] = []

    setData(state => {
      recipients = setRecipients(state.recipients)

      return { recipients }
    })

    for (const recipient of recipients) {
      if (!recipient.token || !recipient.amount || !recipient.address) {
        if (!recipient.amount) clearErrors('selectedAccount')

        setError('recipients', '')

        return
      }

      const amountBn = new BSBigHumanAmount(recipient.amount, recipient.token.token.decimals)

      if (amountBn.isNaN() || amountBn.isLessThanOrEqualTo(0)) {
        clearErrors('selectedAccount')
        setError('recipients', '')

        return
      }

      const tokenBalance = balanceQuery.data?.tokensBalances?.find(tokenBalance =>
        service?.tokenService?.predicateByHash(recipient.token?.token?.hash || '', tokenBalance.token)
      )

      if (!tokenBalance || amountBn.isGreaterThan(tokenBalance.amount)) {
        setError('selectedAccount', t('errors.insufficientFunds'))

        return
      }
    }

    clearErrors(['recipients', 'selectedAccount'])
  }

  const handleSelectAccount = (account?: TAccount) => {
    handleSetRecipients(() => [{ id: UtilsHelper.uuid(), addressInput: currentRecipientAddress.current }])
    setData({ selectedAccount: account, memo: undefined })
  }

  const handleRemoveRecipient = (id: string) => {
    handleSetRecipients(prev => prev.filter(recipient => recipient.id !== id))
  }

  const handleUpdateRecipient = (id: string, newRecipient: Partial<TSendRecipient>) => {
    if (newRecipient.address) currentRecipientAddress.current = undefined

    handleSetRecipients(prev =>
      prev.map(recipient => (recipient.id === id ? { ...recipient, ...newRecipient } : recipient))
    )
  }

  const handleUpdateRecipientAmount = (id: string, amount: number, decimals?: number) => {
    if (lte(amount, 0)) {
      ToastHelper.error({ message: t('errors.amountIsLessOrEqualZero') })
      return
    }

    handleUpdateRecipient(id, {
      amount: new BSBigHumanAmount(amount, decimals).toFormatted(),
    })
  }

  const handleAddRecipient = () => {
    handleSetRecipients(prev => [...prev, { id: UtilsHelper.uuid() }])
  }

  const handleMaxAmount = async (recipient: TSendRecipient) => {
    const encryptedKey = selectedAccount?.encryptedKey
    const encryptedPassword = loginSessionRef.current?.encryptedPassword
    const decimals = recipient.token?.token?.decimals

    if (
      !encryptedPassword ||
      !encryptedKey ||
      !service ||
      !actionState.changed.recipients ||
      !recipient.id ||
      !recipient.address ||
      !recipient.token ||
      isCalculatingMaxAmount
    )
      return

    if (!service.tokenService.predicateByHash(service.feeToken, recipient.token.token)) {
      handleUpdateRecipientAmount(recipient.id, recipient.token.amountNumber, decimals)

      return
    }

    if (!isCalculableFee(service)) {
      handleUpdateRecipientAmount(
        recipient.id,
        new BSBigHumanAmount(recipient.token.amount, decimals).minus(actionData.fee || '0').toNumber(),
        decimals
      )

      return
    }

    isDisabledMaxAmountRef.current = true
    setData({ isLoadingMaxAmount: true, maxAmountRecipientId: recipient.id, isTipChecked: false })

    try {
      const intents = actionData.recipients
        .map(currentRecipient => {
          const receiverAddress = currentRecipient.address
          const token = currentRecipient.token?.token
          const amount = currentRecipient.id === recipient.id ? currentRecipient.token?.amount : currentRecipient.amount

          if (!receiverAddress || !token || !amount) return null

          return { receiverAddress, token, amount }
        })
        .filter(recipient => recipient !== null) as TTransferIntent[]

      const senderAccount = await AccountHelper.getServiceAccount(selectedAccount)

      const fee = await service.calculateTransferFee({ senderAccount, intents })

      handleUpdateRecipientAmount(
        recipient.id,
        new BSBigHumanAmount(recipient.token.amount, decimals).minus(fee).toNumber(),
        decimals
      )
    } catch (error) {
      LoggerHelper.error(error, { where: 'SendPageContent', operation: 'calculateMaxAmount' })

      ToastHelper.error({
        message: isDisconnectedHardwareWalletAccount
          ? tCommon('hardwareWallet.errors.hardwareWalletIsNotConnectOrUnlocked')
          : AppError.wrap(error, t('errors.calculateMaxAmount')).displayMessage,
        id: 'send-calculate-max-amount-error',
      })
    } finally {
      isDisabledMaxAmountRef.current = false
      setData({ isLoadingMaxAmount: false, maxAmountRecipientId: '' })
    }
  }

  const handleToggleTip = (isTipChecked: boolean) => {
    setData({ isTipChecked, tipError: undefined })
  }

  const handleTipCustomAmountChange = (tipCustomAmount?: string) => {
    if (!tipCustomAmount || !tipConfig) {
      setData({ tipCustomAmountBn: undefined })

      return
    }

    const tipCustomAmountBn = new BSBigHumanAmount(tipCustomAmount, tipConfig.token.decimals)

    if (!tipCustomAmountBn.isGreaterThan('0')) {
      setData({ tipCustomAmountBn: undefined })

      return
    }

    setData({
      tipCustomAmountBn: tipCustomAmountBn.isGreaterThanOrEqualTo(tipConfig.minBn)
        ? tipCustomAmountBn
        : tipConfig.minBn,
    })
  }

  const handleSubmit = async () => {
    const fields = await getSendFields()

    if (!fields || isSubmitDisabled) return

    const account = fields.selectedAccount

    try {
      await confirmAction({ account })

      const { intents, service, memo } = fields
      const pendingTransactions = await service.transfer({ senderAccount: fields.serviceAccount, intents, memo })

      const notificationPrefix = 'pages:send'
      const notificationSuccessPrefix = `${notificationPrefix}.successNotification`
      const notificationFailurePrefix = `${notificationPrefix}.failureNotification`

      pendingTransactions.forEach(pendingTransaction =>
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
      )

      AnalyticsHelper.logEvent('transaction_executed')

      reset()
      currentRecipientAddress.current = undefined
      handleSelectAccount()

      modalNavigate('success', {
        state: {
          heading: t('title'),
          headingIcon: <TbStepOut aria-hidden />,
          subtitle: t('sendSuccess.title'),
          content: <SendSuccessModalContent transactions={pendingTransactions} account={account} />,
        },
        replace: true,
      })

      reset()
      currentRecipientAddress.current = undefined
      handleSelectAccount()
    } catch (error) {
      LoggerHelper.sentry(error, { where: 'SendPageContent', operation: 'submitSend' })

      if (error instanceof BSError && error.code === 'MEMO_REQUIRED') {
        setError('memo', t('errors.memoRequired'))
        ToastHelper.error({ message: t('errors.memoRequired') })
        return
      }

      const appError = AppError.wrap(error, null)

      if (appError.fromAppError) {
        ToastHelper.error({ message: appError.displayMessage })
        return
      }

      modalNavigate('error', {
        state: {
          heading: t('title'),
          headingIcon: <TbStepOut aria-hidden />,
          subtitle: t('sendFail.title'),
          description: t('sendFail.subtitle'),
          content: <SendErrorModalContent error={appError.displayMessage} />,
        },
      })
    }
  }

  useEffect(() => {
    if (balanceQuery.isLoading || isAmountsLoading) return

    const handleCalculateFee = async () => {
      try {
        const fields = await getSendFields()

        if (!fields || !isCalculableFee(fields.service)) {
          setData({ fee: undefined })
          return
        }

        setData({ isCalculatingFee: true })

        const fee = await fields.service.calculateTransferFee({
          senderAccount: fields.serviceAccount,
          intents: fields.intents,
          memo: fields.memo,
        })

        setData({ fee })

        let totalFeeAmountBn = new BSBigHumanAmount(fee, fields.service.feeToken.decimals)

        fields.intents.forEach(intent => {
          if (!fields.service.tokenService.predicateByHash(fields.service.feeToken, intent.token.hash)) return
          totalFeeAmountBn = totalFeeAmountBn.plus(intent.amount)
        })

        const feeBalance =
          balanceQuery.data?.tokensBalances?.find(({ token }) =>
            fields.service.tokenService.predicateByHash(fields.service.feeToken, token)
          )?.amount || '0'

        if (totalFeeAmountBn.isGreaterThan(feeBalance)) {
          setError('fee', t('errors.insufficientFunds'))
        } else {
          clearErrors('fee')
        }
      } catch (error: any) {
        LoggerHelper.error(error, { where: 'SendPageContent', operation: 'calculateFee' })

        const appError = AppError.wrap(error, t('errors.feeError'))

        ToastHelper.error({
          message: isDisconnectedHardwareWalletAccount
            ? tCommon('hardwareWallet.errors.hardwareWalletIsNotConnectOrUnlocked')
            : appError.displayMessage,
          id: 'send-calculate-fee-error',
        })

        setError('fee', appError.displayMessage)
        setData({ fee: undefined })
      } finally {
        setData({ isCalculatingFee: false })
      }
    }

    handleCalculateFee()

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    balanceQuery.data,
    actionData.recipients,
    actionData.isTipChecked,
    tipAmount,
    actionData.memo?.value,
    selectedAccount,
  ])

  useEffect(() => {
    if (!service || !isMainnetNetwork || !tipConfig) {
      setData({
        isTipChecked: false,
        isTipDisabled: true,
        tipAmountBn: undefined,
        tipCustomAmountBn: undefined,
        tipFiatPriceBn: undefined,
        tipError: undefined,
      })

      return
    }

    if (exchangeQuery.isLoading || isAmountsLoading || isCalculatingForm || actionState.isActing) {
      setData({ isTipDisabled: true, tipError: undefined })

      return
    }

    let totalFiatPricesBn = new BSBigNumber('0')
    let totalAmountsBn = new BSBigHumanAmount(
      actionData.fee && service.tokenService.predicateByHash(service.feeToken, tipConfig.token) ? actionData.fee : '0',
      tipConfig.token.decimals
    )

    actionData.recipients.forEach(recipient => {
      const amount = recipient.amount
      const tokenBalance = recipient.token
      const token = tokenBalance?.token

      if (!amount || !token) return

      const amountBn = new BSBigHumanAmount(amount, token.decimals)

      totalFiatPricesBn = totalFiatPricesBn.plus(amountBn.multipliedBy(tokenBalance.exchangeConvertedPrice))

      if (service.tokenService.predicateByHash(token, tipConfig.token)) {
        totalAmountsBn = totalAmountsBn.plus(amountBn)
      }
    })

    const isTipDisabled = isFeeInvalid || !actionState.isValid || !!actionState.errors.recipients

    if (!actionData.isTipChecked && isTipDisabled) {
      setData({ isTipDisabled, tipError: undefined })

      return
    }

    if (actionData.isTipChecked && totalFiatPricesBn.isLessThanOrEqualTo('0')) {
      setData({
        isTipChecked: false,
        isTipDisabled,
        tipAmountBn: undefined,
        tipFiatPriceBn: undefined,
        tipError: t('errors.noFiatPriceToTip'),
      })

      return
    }

    const tipTokenBalance = balanceQuery.data?.tokensBalances?.find(tokenBalance =>
      service.tokenService.predicateByHash(tokenBalance.token, tipConfig.token)
    )

    if (actionData.isTipChecked && !tipTokenBalance) {
      setData({
        isTipChecked: false,
        isTipDisabled,
        tipAmountBn: undefined,
        tipFiatPriceBn: undefined,
        tipError: t('errors.noTokenToTip'),
      })

      return
    }

    const tokenFiatPrice = ExchangeHelper.getExchangeConvertedPrice(
      tipConfig.token.hash,
      service.name,
      exchangeQuery.data
    )

    let tipFiatPriceBn: BSBigNumber
    let tipAmountBn: BSBigNumber

    if (actionData.tipCustomAmountBn) {
      tipAmountBn = actionData.tipCustomAmountBn
      tipFiatPriceBn = tipAmountBn.multipliedBy(tokenFiatPrice)
    } else {
      tipFiatPriceBn = totalFiatPricesBn.multipliedBy(ConstantsHelper.tipPercentageBn)
      tipAmountBn = new BSBigHumanAmount(tipFiatPriceBn.toFixed(), tipConfig.token.decimals).dividedBy(tokenFiatPrice)
    }

    if (tipAmountBn.isLessThan(tipConfig.minBn)) {
      tipFiatPriceBn = tipConfig.minBn.multipliedBy(tokenFiatPrice)
      tipAmountBn = tipConfig.minBn
    }

    totalAmountsBn = totalAmountsBn.plus(tipAmountBn)

    if (actionData.isTipChecked && tipTokenBalance && totalAmountsBn.isGreaterThan(tipTokenBalance.amount)) {
      setData({
        isTipDisabled,
        tipAmountBn,
        tipFiatPriceBn,
        tipError: t('errors.noAmountToTip'),
      })

      return
    }

    setData({ isTipDisabled, tipAmountBn, tipFiatPriceBn, tipError: undefined })

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    actionData.fee,
    actionData.isTipChecked,
    actionData.recipients,
    actionData.tipCustomAmountBn,
    actionState.errors.recipients,
    actionState.isActing,
    actionState.isValid,
    balanceQuery.data?.tokensBalances,
    exchangeQuery.data,
    exchangeQuery.isLoading,
    isAmountsLoading,
    isCalculatingForm,
    isFeeInvalid,
    isMainnetNetwork,
    service,
    tipConfig,
  ])

  useEffect(() => {
    handleSelectAccount(account)

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account])

  return (
    <section className="flex min-h-0 w-full grow flex-col items-center rounded-sm bg-gray-800 px-4 text-sm">
      <h2 className="mt-4 mb-3 w-full text-left text-white">{t('subtitle')}</h2>

      <Separator />

      <div
        className="my-2 flex min-h-0 w-full max-w-133 grow flex-col items-center overflow-auto px-5 py-8"
        style={{ scrollbarGutter: 'stable' }}
      >
        <ActionStep
          className="rounded-sm bg-gray-700/60 px-4"
          title={t('sourceAccountLabel')}
          leftIcon={<TbStepOut aria-hidden />}
        >
          <GreyAccountSelect
            onSelect={handleSelectAccount}
            disabled={isCalculatingForm}
            selectedAccount={actionData.selectedAccount}
          />
        </ActionStep>

        <ActionStepSeparator />

        <div className="relative mt-2 flex w-full flex-col gap-3">
          <AnimatePresence initial={false} mode="popLayout">
            {actionData.recipients.map((recipient, index) => (
              <motion.div
                key={recipient.id}
                layout
                initial={isMultiTransfer ? { opacity: 0, y: -20, scale: 0.95 } : false}
                animate={isMultiTransfer ? { opacity: 1, y: 0, scale: 1 } : false}
                exit={isMultiTransfer ? { opacity: 0, y: -20, scale: 0.95 } : undefined}
                transition={{
                  duration: 0.2,
                  layout: { duration: 0.2 },
                }}
              >
                <SendRecipient
                  onRemoveRecipient={() => handleRemoveRecipient(recipient.id)}
                  onUpdateRecipient={updatedRecipient => handleUpdateRecipient(recipient.id, updatedRecipient)}
                  order={index + 1}
                  selectedAccount={actionData.selectedAccount}
                  recipient={recipient}
                  removable={isMultiTransfer}
                  balance={balanceQuery}
                  isLoadingMaxAmount={actionData.maxAmountRecipientId === recipient.id}
                  isDisabledMaxAmount={isCalculatingForm}
                  onMaxAmount={handleMaxAmount}
                />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        <Button
          label={t('addRecipientButtonLabel')}
          className="mt-2 w-64"
          variant="text"
          colorSchema={isAccountDisabled ? 'white' : 'neon'}
          flat
          disabled={isAccountDisabled}
          iconsOnEdge={false}
          leftIcon={<TbPlus aria-hidden />}
          onClick={handleAddRecipient}
        />

        {service && hasMemo(service) && (
          <TransactionMemoActionStep
            className="mt-2"
            service={service}
            memo={actionData.memo}
            disabled={isAccountDisabled}
            errorMessage={actionState.errors.memo}
            onChange={memo => setData({ memo })}
          />
        )}

        {actionData.selectedAccount && !service?.isMultiTransferSupported && isMultiTransfer && (
          <Banner
            type="warning"
            className="mt-2 w-full"
            message={t('separatelyTransferWarning', {
              blockchain: tCommon(`blockchain.${actionData.selectedAccount.blockchain}`),
            })}
          />
        )}

        {(!service || (service && isCalculableFee(service))) && (
          <TransactionFeeActionStep
            fee={actionData.fee || '0'}
            isCalculatingFee={actionData.isCalculatingFee}
            service={service}
            className="min-h-auto"
          />
        )}

        {isMainnetNetwork && tipConfig && actionData.tipAmountBn && actionData.tipFiatPriceBn && (
          <SendTip
            className="mt-2"
            amountBn={actionData.tipAmountBn}
            customAmountBn={actionData.tipCustomAmountBn}
            fiatPriceBn={actionData.tipFiatPriceBn}
            token={tipConfig.token}
            isChecked={actionData.isTipChecked}
            isDisabled={actionData.isTipDisabled}
            isLoading={exchangeQuery.isLoading}
            onChange={handleToggleTip}
            onCustomAmountChange={handleTipCustomAmountChange}
          />
        )}

        {errorBannerMessage && <AlertErrorBanner className="mt-2 w-full" message={errorBannerMessage} />}

        <Button
          label={tCommon('general.continue')}
          className="mt-6 mb-4 w-full max-w-64"
          iconsOnEdge={false}
          loading={actionState.isActing}
          disabled={isSubmitDisabled}
          rightIcon={<MdArrowForward aria-hidden />}
          onClick={handleAct(handleSubmit)}
        />
      </div>
    </section>
  )
}
