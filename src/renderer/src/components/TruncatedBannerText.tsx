import { ReactNode } from 'react'

import { StyleHelper } from '@renderer/helpers/StyleHelper'

import { useIsTruncated } from '@renderer/hooks/useIsTruncated'

import { Tooltip } from './Tooltip'

type TProps = {
  title: string
  children?: ReactNode
  className?: string
}

export const TruncatedBannerText = ({ title, children, className }: TProps) => {
  const { ref, isTruncated } = useIsTruncated<HTMLSpanElement>()

  return (
    <Tooltip
      title={title}
      open={isTruncated ? undefined : false}
      variant="black"
      delayDuration={0}
      contentProps={{ className: 'max-w-64' }}
    >
      <span ref={ref} className={StyleHelper.mergeStyles('truncate text-gray-300', className)}>
        {children || title}
      </span>
    </Tooltip>
  )
}
