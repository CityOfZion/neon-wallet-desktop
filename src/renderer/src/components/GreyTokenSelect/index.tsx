import { useEffect, useMemo, useRef, useState } from 'react'

import { BSBigNumber } from '@cityofzion/blockchain-service'
import type { TBSServiceName } from '@cityofzion/bs-multichain'
import { useVirtualizer } from '@tanstack/react-virtual'
import { useTranslation } from 'react-i18next'
import { RemoveScroll } from 'react-remove-scroll'
import { match } from 'ts-pattern'

import { Loader } from '@renderer/components/Loader'
import { Popover } from '@renderer/components/Popover'
import { Separator } from '@renderer/components/Separator'

import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { StyleHelper } from '@renderer/helpers/StyleHelper'

import { TBalance } from '@shared/types/query'

import { Command } from '../Command'
import { GreyTokenSelectItem } from './GreyTokenSelectItem'

export type TGreyTokenSelectToken = {
  symbol: string
  name?: string
  imageUrl?: string
  hash?: string
  network?: string
  chain?: string
  blockchain?: TBSServiceName
  amount?: string
}

type TProps<T extends TGreyTokenSelectToken> = {
  tokens: T[]
  selectedToken?: T
  onSelect?: (token: T) => void
  loading?: boolean
  balance?: TBalance
  disabled?: boolean
  blockchain?: TBSServiceName
  triggerClassName?: string
}

const splitWords = (words: string) => {
  return words
    .toLowerCase()
    .split(/[\s|]+/)
    .filter(Boolean)
}

export const GreyTokenSelect = <T extends TGreyTokenSelectToken>({
  tokens,
  loading = false,
  selectedToken,
  onSelect,
  balance,
  disabled = false,
  blockchain,
  triggerClassName,
}: TProps<T>) => {
  const { t } = useTranslation('components', { keyPrefix: 'greyTokenSelect' })
  const { t: tCommonBlockchain } = useTranslation('common', { keyPrefix: 'blockchain' })

  const [filter, setFilter] = useState('')
  const [open, setOpen] = useState(false)

  const parentRef = useRef<HTMLDivElement>(null)

  const fallbackBlockchain = balance?.blockchain || blockchain
  const isDisabled = loading || disabled

  const sortedTokens = useMemo(() => {
    let newTokens = tokens

    if (fallbackBlockchain) {
      newTokens = newTokens.filter(token => !token.blockchain || token.blockchain === fallbackBlockchain)

      if (balance) {
        const service = BlockchainServiceHelper.bsAggregator.blockchainServicesByName[fallbackBlockchain]

        newTokens = newTokens.map(token => {
          const tokenBalance = balance.tokensBalances.find(
            tokenBalance => !!token.hash && service.tokenService.predicateByHash(token.hash, tokenBalance.token)
          )

          return {
            ...token,
            blockchain: token.blockchain || tokenBalance?.blockchain || fallbackBlockchain,
            amount: tokenBalance?.amount,
          }
        })
      }
    }

    return newTokens.toSorted((a, b) => new BSBigNumber(b.amount || 0).comparedTo(a.amount || 0) || 0)
  }, [tokens, balance, fallbackBlockchain])

  const filteredTokens = useMemo(() => {
    const filteredWords = splitWords(filter)

    if (filteredWords.length === 0) return sortedTokens

    const rankedTokens: { token: T; rank: number }[] = []

    sortedTokens.forEach(token => {
      const tokenBlockchain = token.blockchain || fallbackBlockchain || token.network || token.chain

      const blockchainName = tokenBlockchain
        ? tCommonBlockchain(tokenBlockchain, { defaultValue: tokenBlockchain })
        : undefined

      const symbol = token.symbol.toLowerCase().trim()
      const nameWords = splitWords(token.name || '')
      const blockchainWords = splitWords(blockchainName || '')

      const matchesAllWords = filteredWords.every(
        word =>
          symbol.includes(word) ||
          nameWords.some(nameWord => nameWord.includes(word)) ||
          blockchainWords.some(blockchainWord => blockchainWord.includes(word))
      )

      if (!matchesAllWords) return

      let rank = 4

      if (filteredWords.some(word => symbol === word)) rank = 0
      else if (filteredWords.some(word => symbol.startsWith(word))) rank = 1
      else if (filteredWords.some(word => symbol.includes(word))) rank = 2
      else if (filteredWords.some(word => nameWords.some(nameWord => nameWord.includes(word)))) rank = 3

      rankedTokens.push({ token, rank })
    })

    return rankedTokens.toSorted((a, b) => a.rank - b.rank).map(({ token }) => token)
  }, [sortedTokens, filter, fallbackBlockchain, tCommonBlockchain])

  const rowVirtualizer = useVirtualizer({
    count: filteredTokens.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 40,
  })

  const handleFilterChange = (value: string) => {
    rowVirtualizer.scrollToOffset(0, { behavior: 'smooth' })
    rowVirtualizer.scrollOffset = 0

    setFilter(value)
  }

  const handleClickToken = (token: T) => {
    onSelect?.(token)
    setOpen(false)
  }

  useEffect(() => {
    if (!open) {
      setFilter('')

      return
    }

    // It is necessary to wait the popover to be opened to measure the height of the parent element
    setTimeout(() => {
      rowVirtualizer._willUpdate()
    }, 0)
  }, [open, rowVirtualizer])

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        disabled={isDisabled}
        aria-disabled={isDisabled}
        className={StyleHelper.mergeStyles(
          'bg-asphalt aria-expanded:bg-asphalt flex h-8.5 w-36 min-w-3 items-center gap-x-2 rounded-sm px-2',
          {
            'aria-[disabled=false]:hover:bg-asphalt/60 aria-[disabled=false]:focus:bg-asphalt/60 aria-[disabled=false]:active:bg-asphalt/50':
              !selectedToken && !isDisabled,
            'bg-gray-300/15 aria-[disabled=false]:hover:bg-gray-300/30 aria-[disabled=false]:focus:bg-gray-300/30 aria-[disabled=false]:active:bg-gray-300/20':
              selectedToken,
            'opacity-50': isDisabled,
          },
          triggerClassName
        )}
      >
        {match({ loading, isSelectedToken: !!selectedToken })
          .with({ loading: true }, () => <Loader />)
          .with({ isSelectedToken: true }, () => (
            <GreyTokenSelectItem token={selectedToken!} blockchain={selectedToken!.blockchain || fallbackBlockchain} />
          ))
          .otherwise(() => (
            <span className="text-neon w-full text-center text-sm font-medium">{t('placeholder')}</span>
          ))}
      </Popover.Trigger>

      <Popover.Content className="max-w-48 bg-transparent" align="end" sideOffset={-34}>
        <RemoveScroll>
          <Command.Root shouldFilter={false}>
            <Command.Input value={filter} onValueChange={handleFilterChange} maxLength={50} />

            <Command.List ref={parentRef} className="max-h-44">
              <Command.Empty>{t('empty')}</Command.Empty>

              <Command.Group
                style={{ height: `${rowVirtualizer.getTotalSize()}px`, width: '100%', position: 'relative' }}
              >
                {rowVirtualizer.getVirtualItems().map((virtualItem, _, array) => {
                  const token = filteredTokens[virtualItem.index]
                  const value = `${token.symbol}-${token.hash}-${virtualItem.key}`

                  return (
                    <Command.Item
                      key={virtualItem.key}
                      value={value}
                      onSelect={() => handleClickToken(token)}
                      className="absolute top-0 left-0 h-10 w-full cursor-pointer flex-col"
                      style={{ height: `${virtualItem.size}px`, transform: `translateY(${virtualItem.start}px)` }}
                    >
                      <div className="flex size-full items-center gap-x-2">
                        <GreyTokenSelectItem token={token} blockchain={token.blockchain || fallbackBlockchain} />
                      </div>

                      {virtualItem.index + 1 !== array.length && <Separator />}
                    </Command.Item>
                  )
                })}
              </Command.Group>
            </Command.List>
          </Command.Root>
        </RemoveScroll>
      </Popover.Content>
    </Popover.Root>
  )
}
