import type { ComponentProps } from 'react'

import { Switch as BaseSwitch } from '@base-ui/react/switch'
import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'

const switchVariants = cva(
  'peer inline-flex shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:shadow-focus focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 data-checked:bg-primary data-unchecked:bg-input',
  {
    variants: {
      size: {
        default: 'h-6 w-11',
        sm: 'h-5 w-9 [&>[data-slot=switch-thumb]]:size-4 [&>[data-slot=switch-thumb]]:data-[checked]:translate-x-4',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  },
)

export interface SwitchProps extends ComponentProps<typeof BaseSwitch.Root>, VariantProps<typeof switchVariants> {}

function Switch({ className, size, ...props }: SwitchProps) {
  return (
    <BaseSwitch.Root data-slot="switch" className={cn(switchVariants({ size }), className)} {...props}>
      <BaseSwitch.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block size-5 rounded-full bg-background shadow-lg ring-0 transition-transform data-checked:translate-x-5 data-unchecked:translate-x-0"
      />
    </BaseSwitch.Root>
  )
}

export { Switch }
