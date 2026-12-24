import { ComponentPropsWithoutRef, type ComponentRef, forwardRef } from 'react'

import * as RadixRadioGroup from '@radix-ui/react-radio-group'

import { StyleHelper } from '@renderer/helpers/StyleHelper'

import { Separator } from './Separator'

const Group = forwardRef<
  ComponentRef<typeof RadixRadioGroup.Root>,
  ComponentPropsWithoutRef<typeof RadixRadioGroup.Root>
>((props, ref) => {
  return <RadixRadioGroup.Root {...props} ref={ref} />
})

type ItemProps = ComponentPropsWithoutRef<typeof RadixRadioGroup.Item> & {
  separatorClassName?: string
  contentClassName?: string
  withSeparator?: boolean
}

const Item = forwardRef<ComponentRef<typeof RadixRadioGroup.Item>, ItemProps>(
  ({ className, separatorClassName, contentClassName, withSeparator = true, children, ...props }, ref) => {
    return (
      <RadixRadioGroup.Item
        {...props}
        ref={ref}
        className={StyleHelper.mergeStyles('group flex h-10 w-full flex-col', className)}
      >
        <div
          className={StyleHelper.mergeStyles(
            'hover:bg-asphalt focus:bg-asphalt active:bg-asphalt flex size-full cursor-pointer flex-row items-center justify-between gap-x-4 gap-y-2 bg-transparent px-5 outline-hidden transition-colors',
            contentClassName
          )}
        >
          {children}
        </div>

        {withSeparator && (
          <div className={StyleHelper.mergeStyles('w-full px-4 group-last:hidden', separatorClassName)}>
            <Separator />
          </div>
        )}
      </RadixRadioGroup.Item>
    )
  }
)

const Indicator = forwardRef<
  ComponentRef<typeof RadixRadioGroup.Indicator>,
  ComponentPropsWithoutRef<typeof RadixRadioGroup.Indicator>
>((props, ref) => {
  return (
    <div className="group-data-[state=checked]:border-neon min-size-4 max-size-4 size-4 cursor-pointer rounded-full border-2 bg-transparent outline-hidden group-data-[state=unchecked]:border-gray-300">
      <RadixRadioGroup.Indicator
        {...props}
        ref={ref}
        className={StyleHelper.mergeStyles(
          "after:bg-neon relative flex size-full items-center justify-center after:block after:size-2 after:rounded-[50%] after:content-['']",
          props.className
        )}
      />
    </div>
  )
})

export const RadioGroup = { Group, Item, Indicator }
