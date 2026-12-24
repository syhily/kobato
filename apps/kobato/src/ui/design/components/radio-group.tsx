import type { ComponentProps } from 'react'

import { Radio as BaseRadio } from '@base-ui/react/radio'
import { RadioGroup as BaseRadioGroup } from '@base-ui/react/radio-group'
import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'

const radioGroupVariants = cva('grid w-full', {
  variants: {
    columns: {
      2: 'grid-cols-2',
    },
    gap: {
      default: 'gap-3',
      sm: 'gap-2',
    },
  },
  defaultVariants: {
    gap: 'default',
  },
})

export interface RadioGroupProps
  extends ComponentProps<typeof BaseRadioGroup>, VariantProps<typeof radioGroupVariants> {}

function RadioGroup({ className, columns, gap, ...props }: RadioGroupProps) {
  return (
    <BaseRadioGroup
      data-slot="radio-group"
      className={cn(radioGroupVariants({ columns, gap }), className)}
      {...props}
    />
  )
}

function RadioGroupItem({ className, ...props }: ComponentProps<typeof BaseRadio.Root>) {
  return (
    <BaseRadio.Root
      data-slot="radio-group-item"
      className={cn(
        'peer relative inline-flex aspect-square size-4 shrink-0 items-center justify-center rounded-full border border-line-muted outline-none',
        'after:absolute after:-inset-x-3 after:-inset-y-2',
        'focus-visible:border-ring focus-visible:shadow-focus',
        'disabled:cursor-not-allowed disabled:opacity-50',
        'aria-invalid:border-destructive',
        'data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground',
        className,
      )}
      {...props}
    >
      <BaseRadio.Indicator data-slot="radio-group-indicator" className="flex size-4 items-center justify-center">
        <span className="size-2 rounded-full bg-primary-foreground" />
      </BaseRadio.Indicator>
    </BaseRadio.Root>
  )
}

export { RadioGroup, RadioGroupItem }
