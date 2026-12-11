import { useEffect, useMemo, useState } from 'react'

import { BSBigHumanAmount, type TBSToken } from '@cityofzion/blockchain-service'
import { BSStellarConstants, type TBSStellarName } from '@cityofzion/bs-stellar'
import { addMinutes, format, startOfToday } from 'date-fns'
import { useTranslation } from 'react-i18next'
import { match } from 'ts-pattern'

import { ActionStep } from '@renderer/components/ActionStep'
import { ActionStepSeparator } from '@renderer/components/ActionStepSeparator'
import { AlertErrorBanner } from '@renderer/components/AlertErrorBanner'
import { Banner } from '@renderer/components/Banner'
import { Button } from '@renderer/components/Button'
import { DatePicker } from '@renderer/components/DatePicker'
import { GreyAccountSelect } from '@renderer/components/GreyAccountSelect'
import { GreyAmountInput } from '@renderer/components/GreyAmountInput'
import { GreyTokenSelect } from '@renderer/components/GreyTokenSelect'
import { IconButton } from '@renderer/components/IconButton'
import { Input } from '@renderer/components/Input'
import { Select } from '@renderer/components/Select'
import { Separator } from '@renderer/components/Separator'
import { Tooltip } from '@renderer/components/Tooltip'

import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { CurrencyHelper } from '@renderer/helpers/CurrencyHelper'
import { DateHelper } from '@renderer/helpers/DateHelper'
import { StellarScheduledPaymentsHelper } from '@renderer/helpers/StellarScheduledPaymentsHelper'
import { StringHelper } from '@renderer/helpers/StringHelper'
import { TestHelper } from '@renderer/helpers/TestHelper'

import { useActions } from '@renderer/hooks/useActions'
import { useBalance } from '@renderer/hooks/useBalances'
import { useConfirmAction } from '@renderer/hooks/useConfirmAction'
import { useModalNavigate } from '@renderer/hooks/useModalRouter'
import {
  useCurrencySelector,
  useLanguageSelector,
  useSelectedNetworkByBlockchainSelector,
} from '@renderer/hooks/useSettingsSelector'
import {
  useStellarScheduledPaymentsMutation,
  useStellarScheduledPaymentsTokens,
} from '@renderer/hooks/useStellarScheduledPayments'
import { useStellarSmartWallet, useStellarSmartWalletBalancesQuery } from '@renderer/hooks/useStellarSmartWallet'

import { SendErrorModalContent } from '@renderer/routes/pages/Send/SendErrorModalContent'

import MdArrowForward from '@renderer/assets/images/md-arrow-forward.svg?react'
import MdCalendarMonth from '@renderer/assets/images/md-calendar-month.svg?react'
import TbClock from '@renderer/assets/images/tb-clock.svg?react'
import TbStepInto from '@renderer/assets/images/tb-step-into.svg?react'
import TbStepOut from '@renderer/assets/images/tb-step-out.svg?react'
import TbUsers from '@renderer/assets/images/tb-users.svg?react'
import TbWallet from '@renderer/assets/images/tb-wallet.svg?react'
import VscCircleFilled from '@renderer/assets/images/vsc-circle-filled.svg?react'

import { AppError } from '@shared/helpers/SharedErrorHelper'
import type { TStellarScheduledPaymentsFrequency } from '@shared/types/helpers'
import type { TStellarScheduledPaymentsPayer } from '@shared/types/hooks'
import type { TTokenBalance } from '@shared/types/query'
import type { TAccount, TContactAddress } from '@shared/types/store'

import { StellarScheduledPaymentsPayerSelect } from './StellarScheduledPaymentsPayerSelect'
import { StellarScheduledPaymentsSuccessModalContent } from './StellarScheduledPaymentsSuccessModalContent'
import { StellarSmartWalletCard } from './StellarSmartWalletCard'

type TActionsData = {
  addressInput: string
  tokenKey: string
  amount: string
  frequency: TStellarScheduledPaymentsFrequency
  numberOfPayments: string
  firstPaymentDay: Date
  // Local time in HH:mm, as given by the native time input
  firstPaymentTime: string
}

type TProps = {
  stellarAccount?: TAccount<TBSStellarName>
  isNetworkSupported: boolean
  payer: TStellarScheduledPaymentsPayer
  onSelectAccount: (account: TAccount<TBSStellarName>) => void
  onSelectPayer: (payer: TStellarScheduledPaymentsPayer) => void
  onViewSchedules: () => void
}

const FREQUENCIES: TStellarScheduledPaymentsFrequency[] = ['once', 'weekly', 'monthly']

const DEFAULT_NUMBER_OF_PAYMENTS = '12'

// Suggests a first payment slightly in the future, since the contract rejects schedules that already ended
const FIRST_PAYMENT_MINUTES_OFFSET = 5

// Refreshes the current time so a first payment time that becomes past is flagged while the form is open
const NOW_REFRESH_INTERVAL_IN_MS = 15_000

const buildFirstPaymentDate = (day: Date, time: string) => {
  const [hours, minutes] = time.split(':').map(Number)
  const date = new Date(day)

  date.setHours(hours, minutes, 0, 0)

  return date
}

const isInPast = (date: Date) => date.getTime() <= Date.now()

// Stellar token hashes are the issuer address, so the symbol is needed to tell apart assets from the same issuer
const buildTokenKey = (token: TBSToken) => `${token.symbol}:${token.hash}`

const buildInitialData = (): TActionsData => ({
  addressInput: '',
  // Native XLM is preselected, as it's the token every Stellar account holds
  tokenKey: buildTokenKey(BSStellarConstants.NATIVE_TOKEN),
  amount: '',
  frequency: 'monthly',
  numberOfPayments: DEFAULT_NUMBER_OF_PAYMENTS,
  firstPaymentDay: startOfToday(),
  firstPaymentTime: format(addMinutes(new Date(), FIRST_PAYMENT_MINUTES_OFFSET), 'HH:mm'),
})

export const StellarScheduledPaymentsForm = ({
  stellarAccount,
  isNetworkSupported,
  payer,
  onSelectAccount,
  onSelectPayer,
  onViewSchedules,
}: TProps) => {
  const { t } = useTranslation('pages', { keyPrefix: 'stellarScheduledPayments' })
  const { t: tForm } = useTranslation('pages', { keyPrefix: 'stellarScheduledPayments.form' })
  const { t: tHooks } = useTranslation('hooks', { keyPrefix: 'useStellarScheduledPaymentsMutation' })
  const { t: tCommon } = useTranslation('common')
  const { modalNavigate, modalNavigateWrapper } = useModalNavigate()
  const { confirmAction } = useConfirmAction()
  const { language } = useLanguageSelector()
  const { currency } = useCurrencySelector()
  const {
    networkByBlockchain: { stellar: stellarNetwork },
  } = useSelectedNetworkByBlockchainSelector()
  const balanceQuery = useBalance(stellarAccount)
  const mutation = useStellarScheduledPaymentsMutation({ withFeedback: false })
  const smartWallet = useStellarSmartWallet(stellarAccount)
  const { tokenByContractId } = useStellarScheduledPaymentsTokens(stellarAccount)
  const isSmartWalletPayer = payer === 'smartWallet' && smartWallet.isNetworkSupported

  const [initialData] = useState(buildInitialData)
  const { actionData, actionState, setData, handleAct, reset } = useActions<TActionsData>(initialData)
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), NOW_REFRESH_INTERVAL_IN_MS)

    return () => clearInterval(interval)
  }, [])

  const today = startOfToday()
  const isOnce = actionData.frequency === 'once'
  const isDisabled = !stellarAccount || !isNetworkSupported || stellarAccount.type === 'watch' || actionState.isActing
  const tokenBalances = useMemo(() => balanceQuery.data?.tokensBalances ?? [], [balanceQuery.data?.tokensBalances])
  // Derived from the current balance, so switching accounts never keeps a balance from the previous one
  const tokenBalance: TTokenBalance | undefined = tokenBalances.find(
    ({ token }) => buildTokenKey(token) === actionData.tokenKey
  )
  const token = tokenBalance?.token
  const tokenContractId = token
    ? StellarScheduledPaymentsHelper.getTokenContractId(token, stellarNetwork.id)
    : undefined
  const address = actionData.addressInput.trim()

  // Automatic payments are paid from the Smart Wallet, so its balance is the one that must cover the payment
  const smartWalletBalancesQuery = useStellarSmartWalletBalancesQuery(
    isSmartWalletPayer ? smartWallet.address : undefined,
    tokenContractId ? [tokenContractId] : []
  )
  const smartWalletRawBalance = tokenContractId
    ? smartWalletBalancesQuery.data?.balanceByTokenContractId.get(tokenContractId)
    : undefined

  const addressError = match(address)
    .with('', () => undefined)
    .when(
      value => !BlockchainServiceHelper.bsAggregator.blockchainServicesByName.stellar.validateAddress(value),
      () => tForm('errors.invalidReceiver')
    )
    .when(
      value => value === stellarAccount?.address,
      () => tForm('errors.sameAsPayer')
    )
    .when(
      value => isSmartWalletPayer && value === smartWallet.address,
      () => tForm('errors.sameAsPayer')
    )
    .otherwise(() => undefined)

  const amountBn = new BSBigHumanAmount(actionData.amount || 0, StellarScheduledPaymentsHelper.tokenDecimals)
  const hasValidAmount = !amountBn.isNaN() && amountBn.isGreaterThan(0)
  const hasInsufficientFunds = isSmartWalletPayer
    ? smartWalletRawBalance !== undefined &&
      hasValidAmount &&
      BigInt(StellarScheduledPaymentsHelper.toRawAmount(actionData.amount)) > BigInt(smartWalletRawBalance)
    : !!tokenBalance && hasValidAmount && amountBn.isGreaterThan(tokenBalance.amount)

  const numberOfPayments = Number(actionData.numberOfPayments)
  const isNumberOfPaymentsValid =
    isOnce ||
    (Number.isInteger(numberOfPayments) &&
      numberOfPayments >= 2 &&
      numberOfPayments <= StellarScheduledPaymentsHelper.maxNumberOfPayments)

  const hasFirstPaymentTime = /^\d{2}:\d{2}$/.test(actionData.firstPaymentTime)
  const firstPaymentDate = hasFirstPaymentTime
    ? buildFirstPaymentDate(actionData.firstPaymentDay, actionData.firstPaymentTime)
    : undefined
  const isFirstPaymentInPast = !!firstPaymentDate && firstPaymentDate.getTime() <= now.getTime()
  const isFirstPaymentValid = !!firstPaymentDate && !isFirstPaymentInPast

  const paymentTimestamps = useMemo(() => {
    if (!isNumberOfPaymentsValid || !firstPaymentDate) return []

    return StellarScheduledPaymentsHelper.buildPaymentTimestamps({
      firstPaymentDate,
      frequency: actionData.frequency,
      numberOfPayments,
    })
    // firstPaymentDate is rebuilt every render, so its time value is the dependency
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstPaymentDate?.getTime(), actionData.frequency, numberOfPayments, isNumberOfPaymentsValid])

  const formatTimestamp = (timestamp: number) =>
    DateHelper.formatLocalized(new Date(timestamp * 1000), { format: 'PPp', language })

  const summary =
    hasValidAmount && token && paymentTimestamps.length > 0
      ? match(isOnce)
          .with(true, () =>
            tForm('summaryOnce', {
              amount: amountBn.toFormatted(),
              symbol: token.symbol,
              date: formatTimestamp(paymentTimestamps[0]),
            })
          )
          .otherwise(() =>
            tForm('summaryRecurring', {
              count: paymentTimestamps.length,
              amount: amountBn.toFormatted(),
              symbol: token.symbol,
              firstDate: formatTimestamp(paymentTimestamps[0]),
              lastDate: formatTimestamp(paymentTimestamps[paymentTimestamps.length - 1]),
            })
          )
      : undefined

  const isSubmitDisabled =
    isDisabled ||
    (isSmartWalletPayer && !smartWallet.isAutomationReady) ||
    !address ||
    !!addressError ||
    !token ||
    !hasValidAmount ||
    hasInsufficientFunds ||
    !isFirstPaymentValid ||
    !summary

  const handleSelectContact = (contactAddress: TContactAddress) => {
    setData({ addressInput: contactAddress.address })
  }

  const handleSelectToken = (selectedToken: TBSToken) => {
    setData({ tokenKey: buildTokenKey(selectedToken) })
  }

  const handleSubmit = async (data: TActionsData) => {
    if (!stellarAccount || !token || !tokenContractId || isSubmitDisabled) return

    const submittedFirstPaymentDate = buildFirstPaymentDate(data.firstPaymentDay, data.firstPaymentTime)

    // The confirmation and signing can take a while, so the time is checked again right before submitting
    if (isInPast(submittedFirstPaymentDate)) {
      setNow(new Date())
      return
    }

    try {
      await confirmAction({ account: stellarAccount })
    } catch {
      return
    }

    const amount = new BSBigHumanAmount(data.amount, StellarScheduledPaymentsHelper.tokenDecimals).toFormatted()
    const symbol = token.symbol

    try {
      const { hash } = await mutation.mutateAsync({
        stellarAccount,
        payer: isSmartWalletPayer ? 'smartWallet' : 'account',
        action: {
          type: 'create',
          receiverAddress: address,
          tokenContractId,
          amount: StellarScheduledPaymentsHelper.toRawAmount(data.amount),
          paymentTimestamps: StellarScheduledPaymentsHelper.buildPaymentTimestamps({
            firstPaymentDate: submittedFirstPaymentDate,
            frequency: data.frequency,
            numberOfPayments,
          }),
        },
      })

      modalNavigate('success', {
        state: {
          heading: t('title'),
          headingIcon: <TbClock aria-hidden />,
          subtitle: tForm('success.title'),
          content: (
            <StellarScheduledPaymentsSuccessModalContent
              receiverAddress={address}
              amount={`${amount} ${symbol}`}
              schedule={summary ?? ''}
              transactionHash={hash}
              onViewSchedules={onViewSchedules}
            />
          ),
        },
      })

      reset()
    } catch (error) {
      const contractErrorKey = StellarScheduledPaymentsHelper.getContractErrorKey(error)

      modalNavigate('error', {
        state: {
          heading: t('title'),
          headingIcon: <TbClock aria-hidden />,
          subtitle: tForm('fail.title'),
          description: tForm('fail.subtitle'),
          content: (
            <SendErrorModalContent
              error={
                contractErrorKey
                  ? tHooks(`contractErrors.${contractErrorKey}`)
                  : AppError.wrap(error, tHooks('errorMessage')).displayMessage
              }
            />
          ),
        },
      })
    }
  }

  return (
    <div
      className="my-2 flex min-h-0 w-full max-w-133 grow flex-col items-center overflow-auto px-5 py-8"
      style={{ scrollbarGutter: 'stable' }}
    >
      {!isNetworkSupported && <Banner type="info" className="mb-4 w-full" message={t('unsupportedNetworkMessage')} />}

      <ActionStep
        className="rounded-sm bg-gray-700/60 px-4"
        title={tForm('sourceAccountLabel')}
        leftIcon={<TbStepOut aria-hidden />}
      >
        <GreyAccountSelect
          selectedAccount={stellarAccount}
          blockchains={['stellar']}
          accountTypes={['standard', 'hardware']}
          disabled={!isNetworkSupported || actionState.isActing}
          onSelect={onSelectAccount}
        />
      </ActionStep>

      {smartWallet.isNetworkSupported && (
        <StellarScheduledPaymentsPayerSelect value={payer} disabled={isDisabled} onChange={onSelectPayer} />
      )}

      {isSmartWalletPayer && stellarAccount && (
        <StellarSmartWalletCard stellarAccount={stellarAccount} tokenByContractId={tokenByContractId} />
      )}

      <ActionStepSeparator />

      <div className="mt-2 flex w-full flex-col items-center rounded-sm bg-gray-700/60 px-3.5">
        <ActionStep className="px-0" title={tForm('recipientTitle')} leftIcon={<TbStepInto aria-hidden />} />

        <Separator />

        <div className="my-5 flex w-full items-start justify-between gap-3">
          <Input
            aria-label={tForm('addressLabel')}
            testId="stellar-scheduled-payment-receiver-input"
            value={actionData.addressInput}
            placeholder={tForm('addressPlaceholder')}
            className="w-full"
            errorMessage={addressError}
            clearable={false}
            compacted
            pastable
            disabled={isDisabled}
            rightElement={
              <Tooltip title={isDisabled ? '' : tForm('myContactsButtonLabel')}>
                <IconButton
                  aria-label={tForm('myContactsButtonLabel')}
                  type="button"
                  compacted
                  disabled={isDisabled}
                  icon={<TbUsers aria-hidden />}
                  onClick={modalNavigateWrapper('select-contact', {
                    state: { blockchain: 'stellar', onSelectContact: handleSelectContact },
                  })}
                />
              </Tooltip>
            }
            onChange={event =>
              setData({
                addressInput: StringHelper.removeSpecialCharacters(event.target.value, { allowSpaces: false }),
              })
            }
          />

          <GreyAccountSelect
            blockchains={['stellar']}
            placement="dropdownEnd"
            disabled={isDisabled}
            onSelect={account => setData({ addressInput: account.address })}
          >
            <Button
              label={tForm('myAccountsButtonLabel')}
              variant="text"
              disabled={isDisabled}
              flat
              leftIcon={<TbWallet aria-hidden />}
            />
          </GreyAccountSelect>
        </div>

        <Separator />

        <ActionStep
          title={tForm('tokenLabel')}
          className="px-0"
          leftIcon={<VscCircleFilled aria-hidden className="size-2 text-gray-300" />}
        >
          <GreyTokenSelect
            selectedToken={token}
            tokens={tokenBalances.map(tokenBalance => tokenBalance.token)}
            balance={balanceQuery.data}
            loading={balanceQuery.isLoading}
            disabled={isDisabled}
            onSelect={handleSelectToken}
          />
        </ActionStep>

        <Separator />

        <ActionStep
          title={tForm('amountLabel')}
          className="px-0"
          leftIcon={<VscCircleFilled aria-hidden className="size-2 text-gray-300" />}
        >
          <GreyAmountInput
            aria-label={tForm('amountLabel')}
            value={actionData.amount}
            disabled={isDisabled || !token}
            testId="stellar-scheduled-payment-amount-input"
            onChangeValue={amount => setData({ amount: amount.trim() })}
          />
        </ActionStep>

        <div className="flex w-full justify-between gap-x-4 pb-3 pl-8 text-xs text-gray-100 italic">
          <span className="whitespace-nowrap">{tForm('fiatLabel', { currency: currency.label })}</span>
          <span className="truncate">
            {CurrencyHelper.format(
              hasValidAmount && tokenBalance
                ? amountBn.multipliedBy(tokenBalance.exchangeConvertedPrice).toFormatted()
                : 0,
              { currency, maximumFractionDigits: 6 }
            )}
          </span>
        </div>
      </div>

      <div className="mt-2 flex w-full flex-col items-center rounded-sm bg-gray-700/60 px-3.5">
        <ActionStep className="px-0" title={tForm('scheduleTitle')} leftIcon={<MdCalendarMonth aria-hidden />} />

        <Separator />

        <ActionStep
          title={tForm('frequencyLabel')}
          className="px-0"
          leftIcon={<VscCircleFilled aria-hidden className="size-2 text-gray-300" />}
        >
          <Select.Root
            value={actionData.frequency}
            disabled={isDisabled}
            onValueChange={frequency => setData({ frequency: frequency as TStellarScheduledPaymentsFrequency })}
          >
            <Select.Trigger aria-label={tForm('frequencyLabel')}>
              <Select.Value />

              <Select.Icon className="text-neon" />
            </Select.Trigger>

            <Select.Content>
              {FREQUENCIES.map(frequency => (
                <Select.Item key={frequency} value={frequency}>
                  <Select.ItemText>{tForm(`frequencies.${frequency}`)}</Select.ItemText>

                  <Select.ItemIndicator />
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
        </ActionStep>

        {!isOnce && (
          <>
            <Separator />

            <ActionStep
              title={tForm('numberOfPaymentsLabel')}
              className="px-0"
              leftIcon={<VscCircleFilled aria-hidden className="size-2 text-gray-300" />}
              footer={
                !isNumberOfPaymentsValid && (
                  <span className="text-pink text-xs">
                    {tForm('errors.invalidNumberOfPayments', {
                      max: StellarScheduledPaymentsHelper.maxNumberOfPayments,
                    })}
                  </span>
                )
              }
            >
              <Input
                aria-label={tForm('numberOfPaymentsLabel')}
                testId="stellar-scheduled-payment-number-of-payments-input"
                inputMode="numeric"
                containerClassName="w-36"
                contentClassName="bg-gray-300/15 pl-3 text-sm"
                value={actionData.numberOfPayments}
                clearable={false}
                compacted
                disabled={isDisabled}
                onChange={event => setData({ numberOfPayments: event.target.value.replace(/\D/g, '') })}
              />
            </ActionStep>
          </>
        )}

        <Separator />

        <ActionStep
          title={tForm('firstPaymentDateLabel')}
          className="px-0"
          leftIcon={<VscCircleFilled aria-hidden className="size-2 text-gray-300" />}
          footer={isFirstPaymentInPast && <span className="text-pink text-xs">{tForm('errors.pastFirstPayment')}</span>}
        >
          <div className="flex items-center gap-2">
            <DatePicker.Root>
              <DatePicker.Trigger asChild>
                <Button
                  aria-label={tForm('firstPaymentDateLabel')}
                  label={DateHelper.formatLocalized(actionData.firstPaymentDay, { format: 'PP', language })}
                  flat
                  variant="text"
                  colorSchema="neon"
                  type="button"
                  disabled={isDisabled}
                />
              </DatePicker.Trigger>

              <DatePicker.Picker
                autoFocus
                mode="single"
                required
                disabled={{ before: today }}
                defaultMonth={actionData.firstPaymentDay}
                selected={actionData.firstPaymentDay}
                onSelect={firstPaymentDay => setData({ firstPaymentDay })}
                popoverContentProps={{ align: 'end' }}
              />
            </DatePicker.Root>

            <Input
              aria-label={tForm('firstPaymentTimeLabel')}
              testId="stellar-scheduled-payment-first-payment-time-input"
              type="time"
              containerClassName="w-28"
              contentClassName="bg-gray-300/15 pl-3 text-sm [color-scheme:dark]"
              value={actionData.firstPaymentTime}
              clearable={false}
              compacted
              disabled={isDisabled}
              onChange={event => setData({ firstPaymentTime: event.target.value })}
            />
          </div>
        </ActionStep>

        {summary && <p className="w-full pb-3 pl-8 text-xs text-gray-100 italic">{summary}</p>}
      </div>

      <Banner
        type="info"
        className="mt-2 w-full"
        message={isSmartWalletPayer ? tForm('automaticExecutionMessage') : tForm('manualExecutionMessage')}
      />

      {hasInsufficientFunds && (
        <AlertErrorBanner
          className="mt-2 w-full"
          message={
            isSmartWalletPayer ? tForm('errors.insufficientSmartWalletFunds') : tForm('errors.insufficientFunds')
          }
        />
      )}

      <Button
        label={tCommon('general.continue')}
        className="mt-6 mb-4 w-full max-w-64"
        iconsOnEdge={false}
        loading={actionState.isActing}
        disabled={isSubmitDisabled}
        rightIcon={<MdArrowForward aria-hidden />}
        onClick={handleAct(handleSubmit)}
        {...TestHelper.buildTestObject('stellar-scheduled-payment-submit-button')}
      />
    </div>
  )
}
