import { ReactNode, useId } from 'react'

import { Separator } from '@renderer/components/Separator'

type TProps = {
  title: string
  children: ReactNode
  id?: string
}

export const StellarScheduledPaymentsSection = ({ title, children, id }: TProps) => {
  const generatedId = useId()
  const headingId = id || generatedId

  return (
    <section aria-labelledby={headingId} className="flex w-full flex-col">
      <h2 id={headingId} className="flex h-12 w-full items-center text-sm text-white">
        {title}
      </h2>

      <Separator />

      <div className="mt-2 w-full">{children}</div>
    </section>
  )
}
