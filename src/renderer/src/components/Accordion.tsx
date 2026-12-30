import { ComponentProps } from 'react'

import * as AccordionPrimitive from '@radix-ui/react-accordion'

import { StyleHelper } from '@renderer/helpers/StyleHelper'

import MdExpandMore from '@renderer/assets/images/md-expand-more.svg?react'

const Root = AccordionPrimitive.Root

const Item = ({ className, ...props }: ComponentProps<typeof AccordionPrimitive.Item>) => (
  <AccordionPrimitive.Item className={StyleHelper.mergeStyles('group/accordion-item', className)} {...props} />
)

type TTriggerProps = ComponentProps<typeof AccordionPrimitive.Trigger> & { iconClassName?: string }

const Trigger = ({ className, iconClassName, children, ...props }: TTriggerProps) => (
  <AccordionPrimitive.Header className="flex">
    <AccordionPrimitive.Trigger
      className={StyleHelper.mergeStyles(
        'flex flex-1 items-center justify-between border-b border-gray-100/50 px-2.5 py-2.5 text-sm font-medium transition-all [&[data-state=open]>svg]:rotate-180',
        className
      )}
      {...props}
    >
      {children}

      <MdExpandMore
        aria-hidden
        className={StyleHelper.mergeStyles(
          'size-6 shrink-0 text-gray-100 transition-transform duration-200',
          iconClassName
        )}
      />
    </AccordionPrimitive.Trigger>
  </AccordionPrimitive.Header>
)

const Content = ({ className, children, ...props }: ComponentProps<typeof AccordionPrimitive.Content>) => (
  <AccordionPrimitive.Content
    className="data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down overflow-hidden text-sm"
    {...props}
  >
    <div className={StyleHelper.mergeStyles('pt-0 pb-1.5', className)}>{children}</div>
  </AccordionPrimitive.Content>
)

export const Accordion = { Root, Content, Item, Trigger }
