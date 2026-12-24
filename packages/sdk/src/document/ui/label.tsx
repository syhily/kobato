import type { ComponentProps } from 'react'

import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'

const labelVariants = cva(
  'flex items-center gap-2 text-sm leading-none font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50',
  {
    variants: {
      variant: {
        default: '',
        section: 'text-admin-base font-semibold',
        caption: 'text-xs text-muted-foreground',
        overline: 'text-xs tracking-wide text-muted-foreground uppercase',
      },
      weight: {
        medium: '',
        normal: 'font-normal',
      },
    },
    defaultVariants: {
      variant: 'default',
      weight: 'medium',
    },
  },
)

export interface LabelProps extends ComponentProps<'label'>, VariantProps<typeof labelVariants> {}

function Label({ className, htmlFor, variant, weight, ...props }: LabelProps) {
  return (
    <label
      htmlFor={htmlFor}
      data-slot="label"
      className={cn(labelVariants({ variant, weight }), className)}
      {...props}
    />
  )
}

export { Label, labelVariants }
