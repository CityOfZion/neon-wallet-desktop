import { Fragment, useEffect, useState } from 'react'

import { BSBigHumanAmount } from '@cityofzion/blockchain-service'
import type { TBSServiceName } from '@cityofzion/bs-multichain'
import { useTranslation } from 'react-i18next'

import { ConstantsHelper } from '@renderer/helpers/ConstantsHelper'
import { StringHelper } from '@renderer/helpers/StringHelper'

import { Tooltip } from '../Tooltip'
import { TGreyTokenSelectToken } from '.'

type TProps = {
  token: TGreyTokenSelectToken
  blockchain?: TBSServiceName
}

const defaultTokenImageUrl = `${ConstantsHelper.neonIconsUrl}/tokens/default-token.png`

export const GreyTokenSelectItem = ({ token, blockchain }: TProps) => {
  const { t: tCommonBlockchain } = useTranslation('common', { keyPrefix: 'blockchain' })

  const blockchainName = blockchain || token.network || token.chain
  const blockchainLabel = blockchain ? tCommonBlockchain(blockchain, { defaultValue: blockchainName }) : blockchainName
  const defaultImageUrl = `${ConstantsHelper.neonIconsUrl}/tokens/${blockchainName}/${token.hash}.png`

  const [imageUrl, setImageUrl] = useState(defaultImageUrl)

  const handleError = () => {
    const nextImageUrl = token.imageUrl

    setImageUrl(!!nextImageUrl && nextImageUrl !== imageUrl ? nextImageUrl : defaultTokenImageUrl)
  }

  useEffect(() => {
    setImageUrl(defaultImageUrl)
  }, [defaultImageUrl])

  return (
    <Fragment>
      <img
        src={imageUrl}
        alt={token.symbol}
        className="max-size-4 min-size-4 size-4 rounded-full"
        onError={handleError}
      />

      <Tooltip
        title={blockchainLabel ? `${token.symbol} | ${blockchainLabel}` : ''}
        contentProps={{ className: 'uppercase' }}
      >
        <span className="w-fit min-w-0 truncate text-left text-sm text-gray-100 uppercase">
          <span className="text-white">{StringHelper.truncate(token.symbol, 4)}</span>
          {blockchainLabel && ` | ${blockchainLabel}`}
        </span>
      </Tooltip>

      {token.amount && (
        <span className="text-1xs text-neon ml-auto">{new BSBigHumanAmount(token.amount, 6).toFormatted()}</span>
      )}
    </Fragment>
  )
}
