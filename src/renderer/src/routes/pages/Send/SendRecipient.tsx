import { ChangeEvent, useEffect } from 'react'

import { BSBigHumanAmount, TBSToken } from '@cityofzion/blockchain-service'
import { useIsPresent } from 'motion/react'
import { useTranslation } from 'react-i18next'

import { ActionStep } from '@renderer/components/ActionStep'
import { Button } from '@renderer/components/Button'
import { GreyAccountSelect } from '@renderer/components/GreyAccountSelect'
import { GreyAmountInput } from '@renderer/components/GreyAmountInput'
import { GreyTokenSelect } from '@renderer/components/GreyTokenSelect'
import { IconButton } from '@renderer/components/IconButton'
import { Input } from '@renderer/components/Input'
import { Separator } from '@renderer/components/Separator'
import { Tooltip } from '@renderer/components/Tooltip'

import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { CurrencyHelper } from '@renderer/helpers/CurrencyHelper'
import { StringHelper } from '@renderer/helpers/StringHelper'

import { useDebounceFunction } from '@renderer/hooks/useDebounceFunction'
import { useModalNavigate } from '@renderer/hooks/useModalRouter'
import { useNameService } from '@renderer/hooks/useNameService'
import { useCurrencySelector } from '@renderer/hooks/useSettingsSelector'

import TbStepInto from '@renderer/assets/images/tb-step-into.svg?react'
import TbUsers from '@renderer/assets/images/tb-users.svg?react'
import TbWallet from '@renderer/assets/images/tb-wallet.svg?react'
import VscCircleFilled from '@renderer/assets/images/vsc-circle-filled.svg?react'

import { TTokenBalance, TUseBalanceResult } from '@shared/types/query'
import { TAccount, TContactAddress } from '@shared/types/store'

export type TSendRecipient = {
  id: string
  token?: TTokenBalance
  amount?: string
  isAmountLoading?: boolean
  address?: string
  addressInput?: string
}

type TProps = {
  order: number
  selectedAccount?: TAccount
  recipient: TSendRecipient
  onUpdateRecipient: (recipient: Partial<TSendRecipient>) => void
  onRemoveRecipient: () => void
  removable: boolean
  balance: TUseBalanceResult
  isLoadingMaxAmount: boolean
  isDisabledMaxAmount: boolean
  onMaxAmount: (recipient: TSendRecipient) => void
}

export const SendRecipient = ({
  order,
  selectedAccount,
  recipient,
  onUpdateRecipient,
  onRemoveRecipient,
  removable = false,
  balance,
  isLoadingMaxAmount,
  isDisabledMaxAmount,
  onMaxAmount,
}: TProps) => {
  const { t } = useTranslation('pages', { keyPrefix: 'send.recipient' })
  const { t: tCommon } = useTranslation('common')
  const { modalNavigateWrapper } = useModalNavigate()
  const { currency } = useCurrencySelector()
  const isPresent = useIsPresent()
  const debounce = useDebounceFunction()

  const {
    isNameService,
    validatedAddress,
    isValidAddressOrDomainAddress,
    isValidatingAddressOrDomainAddress,
    validateAddressOrNS,
  } = useNameService()

  const isDisabled = !selectedAccount || isDisabledMaxAmount
  const isAmountDisabled = isDisabled || !recipient.token || !recipient.address

  const handleChangeAddress = (event: ChangeEvent<HTMLInputElement>) => {
    const address = StringHelper.removeSpecialCharacters(event.target.value, { allowSpaces: false, allowDots: true })

    onUpdateRecipient({ addressInput: address, address: undefined })
  }

  const handleSelectContact = (address: TContactAddress) => {
    onUpdateRecipient({ addressInput: address.address, address: undefined })
  }

  const handleSelectToken = (token: TBSToken) => {
    const blockchain = balance?.data?.blockchain

    if (!blockchain) return

    const service = BlockchainServiceHelper.bsAggregator.blockchainServicesByName[blockchain]

    const tokenBalance = balance.data?.tokensBalances?.find(tokenBalance =>
      service.tokenService.predicateByHash(token, tokenBalance.token)
    )

    onUpdateRecipient({ token: tokenBalance, amount: undefined })
  }

  const handleChangeAmount = (amount: string) => {
    amount = amount.trim()

    const isAmountLoading = !!amount

    onUpdateRecipient({ isAmountLoading, amount })

    debounce(() => {
      if (!isAmountLoading) return

      onUpdateRecipient({
        isAmountLoading: false,
        amount: new BSBigHumanAmount(amount, recipient.token?.token?.decimals).toFormatted(),
      })
    })
  }

  const handleSelectAccount = (account: TAccount) => {
    onUpdateRecipient({ addressInput: account.address, address: undefined })
  }

  useEffect(() => {
    if (recipient.addressInput === undefined || !selectedAccount || !isPresent) return

    validateAddressOrNS(recipient.addressInput, selectedAccount.blockchain)

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipient.addressInput, selectedAccount, validateAddressOrNS])

  useEffect(() => {
    if (!isPresent) return

    onUpdateRecipient({ address: validatedAddress })

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validatedAddress])

  return (
    <div className="flex w-full flex-col items-center rounded-sm bg-gray-700/60 px-3.5">
      <ActionStep className="px-0" title={t('title', { order })} leftIcon={<TbStepInto aria-hidden />}>
        {removable && (
          <Button
            label={tCommon('general.remove')}
            variant="text-slim"
            textClassName="text-pink"
            flat
            disabled={isDisabled}
            onClick={() => onRemoveRecipient()}
          />
        )}
      </ActionStep>

      <Separator />

      <div className="my-5 flex w-full flex-col">
        <div className="flex w-full items-start justify-between gap-3">
          <Input
            aria-label={t('addressLabel')}
            testId={`send-recipient-address-input-${order}`}
            value={recipient.addressInput || ''}
            maxLength={200}
            placeholder={t('addressPlaceholder')}
            className="w-full"
            errorMessage={isValidAddressOrDomainAddress === false ? t('errors.invalidAddress') : undefined}
            clearable={false}
            compacted
            pastable
            loading={isValidatingAddressOrDomainAddress}
            disabled={isDisabled}
            rightElement={
              <Tooltip title={isDisabled ? '' : t('myContactsButtonLabel')}>
                <IconButton
                  aria-label={t('myContactsButtonLabel')}
                  type="button"
                  compacted
                  disabled={isDisabled}
                  icon={<TbUsers aria-hidden />}
                  onClick={modalNavigateWrapper('select-contact', {
                    state: {
                      blockchain: selectedAccount?.blockchain,
                      onSelectContact: handleSelectContact,
                    },
                  })}
                />
              </Tooltip>
            }
            onChange={handleChangeAddress}
          />

          <GreyAccountSelect
            blockchains={selectedAccount ? [selectedAccount.blockchain] : undefined}
            placement="dropdownEnd"
            hideHardwareWalletInfo
            disabled={isDisabled}
            onSelect={handleSelectAccount}
          >
            <Button
              label={t('myAccountsButtonLabel')}
              variant="text"
              disabled={isDisabled}
              flat
              leftIcon={<TbWallet aria-hidden />}
            />
          </GreyAccountSelect>
        </div>

        {isNameService && <span className="text-neon mt-1 block text-xs">{validatedAddress}</span>}
      </div>

      <Separator />

      <ActionStep
        title={t('tokenToSendLabel')}
        className="px-0"
        leftIcon={<VscCircleFilled aria-hidden className="size-2 text-gray-300" />}
      >
        <GreyTokenSelect
          selectedToken={recipient.token?.token}
          tokens={balance?.data?.tokensBalances.map(tokenBalance => tokenBalance.token) || []}
          balance={balance?.data}
          loading={balance?.isLoading}
          disabled={isDisabled}
          onSelect={handleSelectToken}
        />
      </ActionStep>

      <Separator />

      <ActionStep
        title={t('amountLabel')}
        className="px-0"
        leftIcon={<VscCircleFilled aria-hidden className="size-2 text-gray-300" />}
      >
        <GreyAmountInput
          aria-label={t('amountLabel')}
          value={recipient.amount || ''}
          maxLength={20}
          disabled={isAmountDisabled}
          maxButtonProps={{
            loading: isLoadingMaxAmount,
            disabled: isAmountDisabled,
            onClick: () => onMaxAmount(recipient),
          }}
          onChangeValue={handleChangeAmount}
        />
      </ActionStep>

      <div className="flex w-full justify-between gap-x-4 pb-3 pl-8 text-xs text-gray-100 italic">
        <span className="whitespace-nowrap">{t('fiatLabel', { currency: currency.label })}</span>
        <span className="truncate">
          {CurrencyHelper.format(
            recipient.amount && recipient.token
              ? new BSBigHumanAmount(recipient.amount, recipient.token.token.decimals)
                  .multipliedBy(recipient.token.exchangeConvertedPrice)
                  .toFormatted()
              : 0,
            { currency, maximumFractionDigits: 6 }
          )}
        </span>
      </div>
    </div>
  )
}
