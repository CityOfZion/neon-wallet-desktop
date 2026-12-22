import { ComponentProps, JSX, ReactNode } from 'react'

import { Separator } from '@renderer/components/Separator'

import { ElementHelper } from '@renderer/helpers/ElementHelper'
import { StyleHelper } from '@renderer/helpers/StyleHelper'

type TProps = {
  heading: ReactNode
  actions?: JSX.Element
} & ComponentProps<'div'>

export const AccountDetailsLayout = ({ heading, actions, children, className, ...props }: TProps): JSX.Element => {
  return (
    <div
      className={StyleHelper.mergeStyles('flex min-h-0 w-full min-w-0 grow flex-col px-4 py-3', className)}
      {...props}
    >
      <div className="mb-3 flex h-7 max-h-7 min-h-7 items-center justify-between gap-x-4 text-sm">
        {ElementHelper.isTextContentValid(heading) ? <h1 className="text-sm text-white">{heading}</h1> : heading}

        {actions}
      </div>

      <Separator />

      <div className="flex w-full grow flex-col overflow-x-hidden overflow-y-auto">{children}</div>
    </div>
  )
}
