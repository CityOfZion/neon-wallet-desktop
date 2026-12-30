import { ComponentProps } from 'react'

import { useTranslation } from 'react-i18next'

import TbX from '@renderer/assets/images/tb-x.svg?react'

type TProps = ComponentProps<'div'>

export const TemporaryLimitsBox = (props: TProps) => {
  const { t } = useTranslation('components', { keyPrefix: 'temporaryLimitsBox' })

  const limits = t('limits', { returnObjects: true })

  return (
    <div {...props}>
      <p className="text-center text-xs text-gray-100">{t('description')}</p>

      <ul className="mt-2 grid w-full grid-cols-2 gap-y-2.5 rounded-sm bg-gray-900/50 p-4">
        {limits.map((limit, index) => (
          <li className="flex items-center gap-x-1" key={`limits-${index}`}>
            <TbX aria-hidden className="text-pink max-size-4 min-size-4 size-4 stroke-[3px]" />
            <p className="relative -top-px text-xs text-gray-100">{limit}</p>
          </li>
        ))}
      </ul>
    </div>
  )
}
