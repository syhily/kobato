import type { ComponentProps } from 'react'

import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'

const inputVariants = cva(
  'flex w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-2 text-base transition-interactive outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive md:text-sm',
  {
    variants: {
      size: {
        xs: 'h-7 px-2.5 text-base md:text-xs',
        sm: 'h-9 text-base md:text-sm',
        default: 'h-10',
        lg: 'h-11',
      },
      variant: {
        default: '',
        search:
          'rounded-xl border-transparent bg-card pr-8 pl-9 shadow-sm transition-field hover:shadow focus-visible:border-primary focus-visible:bg-card focus-visible:ring-2 focus-visible:ring-primary/25',
      },
    },
    defaultVariants: {
      size: 'default',
      variant: 'default',
    },
  },
)

export interface InputProps extends Omit<ComponentProps<'input'>, 'size'>, VariantProps<typeof inputVariants> {}

function Input({ className, type, size, variant, ...props }: InputProps) {
  return <input type={type} data-slot="input" className={cn(inputVariants({ size, variant }), className)} {...props} />
}

export { Input }
