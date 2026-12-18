import { useEffect, useRef } from 'react'

import { motion } from 'motion/react'
import { useTranslation } from 'react-i18next'

import { Separator } from '@renderer/components/Separator'
import { Tooltip } from '@renderer/components/Tooltip'

import { CurrencyHelper } from '@renderer/helpers/CurrencyHelper'
import { SkinHelper } from '@renderer/helpers/SkinHelper'
import { StyleHelper } from '@renderer/helpers/StyleHelper'
import { TestHelper } from '@renderer/helpers/TestHelper'

import { useAccountsByWalletIdSelector } from '@renderer/hooks/useAccountSelector'
import { useBalances } from '@renderer/hooks/useBalances'
import { useCurrencySelector } from '@renderer/hooks/useSettingsSelector'

import { TAccount, TWallet } from '@shared/types/store'

type TProps = {
  onSelect: (account: TAccount) => void
  selectedAccount?: TAccount | undefined
  selectedWallet: TWallet
}

type TAccountItemProps = {
  account: TAccount
  active?: boolean
  onClick?: () => void
}

const AccountItem = ({ account, onClick, active }: TAccountItemProps) => {
  const { t: tCommonBlockchain } = useTranslation('common', { keyPrefix: 'blockchain' })
  const ref = useRef<HTMLDivElement>(null)
  const balance = useBalances([account])
  const { currency } = useCurrencySelector()

  const totalExchangeFormatted = CurrencyHelper.format(balance.exchangeTotal, { currency })
  const accountColor =
    account.skin.type === 'color' ? SkinHelper.accountColorSkins.get(account.skin.id)?.color : undefined

  useEffect(() => {
    if (active) {
      ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [active])

  return (
    <div ref={ref} className="relative">
      {active && (
        <motion.div
          layoutId="accountActiveIndicator"
          className={StyleHelper.mergeStyles('absolute top-0 left-0 z-11 h-full w-0.75', accountColor ?? 'bg-neon')}
          transition={{ duration: 0.15, ease: [0.4, 0, 0.2, 1] }}
        />
      )}

      <button
        onClick={onClick}
        aria-selected={active}
        className="relative flex w-full min-w-0 cursor-pointer items-center gap-x-2.5 px-3 py-2.5 transition-colors hover:bg-gray-900/50 aria-selected:bg-gray-900/50"
      >
        <div className="flex min-w-0 grow flex-col gap-x-2">
          <p className="truncate text-left text-xs text-white">{account.name}</p>

          <div className="flex min-w-0 items-center gap-1 text-xs">
            <span className="shrink-0 text-gray-300">{tCommonBlockchain(account.blockchain)}</span>
            <span aria-hidden className="text-gray-300">
              ·
            </span>

            <Tooltip title={totalExchangeFormatted}>
              <span className="inline-block w-fit max-w-24 truncate text-left text-gray-100">
                {totalExchangeFormatted}
              </span>
            </Tooltip>
          </div>
        </div>
      </button>
    </div>
  )
}

export const AccountList = ({ selectedWallet, selectedAccount, onSelect }: TProps) => {
  const { accountsByWalletId } = useAccountsByWalletIdSelector(selectedWallet.id)

  return (
    <ul
      {...TestHelper.buildTestObject('accounts-wallet-list')}
      className="flex min-h-0 w-full min-w-0 grow flex-col overflow-y-auto"
    >
      {accountsByWalletId.map(account => (
        <li className="group" key={account?.id}>
          <AccountItem
            onClick={() => onSelect(account)}
            account={account}
            active={account.id === selectedAccount?.id}
          />

          <Separator containerClassName="group-last:hidden" />
        </li>
      ))}
    </ul>
  )
}
