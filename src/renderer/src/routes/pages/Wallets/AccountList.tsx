import { cloneElement, useEffect, useRef } from 'react'

import { motion } from 'motion/react'
import { match } from 'ts-pattern'

import { BlockchainIcon } from '@renderer/components/BlockchainIcon'
import { Separator } from '@renderer/components/Separator'
import { Tooltip } from '@renderer/components/Tooltip'

import { CurrencyHelper } from '@renderer/helpers/CurrencyHelper'
import { SkinHelper } from '@renderer/helpers/SkinHelper'
import { StringHelper } from '@renderer/helpers/StringHelper'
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

type TAccountItemBackgroundProps = {
  account: TAccount
}

const AccountItemBackground = ({ account }: TAccountItemBackgroundProps) => {
  const className = 'size-full object-cover opacity-25 object-center blur-[1px]'
  const skin = account.skin

  const element = match(skin)
    .with({ type: 'nft' }, ({ imgUrl }) => <img aria-hidden src={imgUrl} alt="" className={className} />)
    .with({ type: 'local' }, ({ id }) => {
      const component = SkinHelper.localSkins.get(id)?.component

      return component ? cloneElement(component, { 'aria-hidden': true, className }) : null
    })
    .otherwise(() => null)

  if (!element) return null

  return <div className="absolute inset-0 overflow-hidden">{element}</div>
}

const AccountItem = ({ account, onClick, active }: TAccountItemProps) => {
  const ref = useRef<HTMLDivElement>(null)
  const balance = useBalances([account])
  const { currency } = useCurrencySelector()

  const totalExchangeFormatted = CurrencyHelper.format(balance.exchangeTotal, { currency })

  const accountSkinColor = SkinHelper.getAccountSkinColor(account)

  useEffect(() => {
    if (active) {
      ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [active])

  return (
    <div ref={ref} className="relative">
      <AccountItemBackground account={account} />

      {active && (
        <motion.div
          layoutId="accountActiveIndicator"
          className={StyleHelper.mergeStyles('absolute top-0 left-0 z-11 h-full w-1', accountSkinColor || 'bg-neon')}
          transition={{ duration: 0.15, ease: [0.4, 0, 0.2, 1] }}
        />
      )}

      <button
        aria-current={active}
        className="relative flex w-full min-w-0 cursor-pointer items-center gap-x-2 px-3 py-2.25 transition-colors hover:bg-gray-900/50 focus:bg-gray-900/50 active:bg-gray-900/40"
        onClick={onClick}
      >
        <BlockchainIcon
          blockchain={account.blockchain}
          className="min-size-3 max-size-3 size-3 shrink-0 text-current"
        />

        <span className="flex min-w-18 grow flex-col gap-y-0.5 text-left text-xs">
          <Tooltip title={account.name}>
            <span className="inline-block w-fit max-w-full truncate text-white">{account.name}</span>
          </Tooltip>

          <Tooltip title={account.address} contentProps={{ className: 'mx-4' }}>
            <span className="inline-block w-fit whitespace-nowrap text-gray-100">
              {StringHelper.truncateMiddle(account.address, 8)}
            </span>
          </Tooltip>
        </span>

        <Tooltip title={totalExchangeFormatted}>
          <span className="inline-block min-w-8 truncate text-right text-xs text-gray-100">
            {totalExchangeFormatted}
          </span>
        </Tooltip>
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
        <li className="group" key={`account-${account.id}`}>
          <AccountItem
            account={account}
            active={account.id === selectedAccount?.id}
            onClick={() => onSelect(account)}
          />

          <Separator containerClassName="px-3 group-last:hidden" />
        </li>
      ))}
    </ul>
  )
}
