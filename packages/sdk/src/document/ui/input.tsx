import type { ComponentProps } from 'react'

import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'

const inputVariants = cva(
  'flex w-full min-w-0 rounded-sm border border-line-muted bg-transparent transition-interactive outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive',
  {
    variants: {
      size: {
        default: 'h-10 px-3 py-2 text-base md:text-sm',
        xs: 'h-7 px-3 py-2 text-xs md:text-sm',
        md: 'h-10 px-3 py-2 text-base md:text-sm',
        sm: 'h-9 px-3 py-2 text-base md:text-sm',
        compact: 'h-8 px-3 py-2 text-sm',
        lg: 'h-11 px-4 py-2 text-base',
      },
      variant: {
        default: '',
        auth: 'h-auth-input rounded-xl border-0 bg-muted/50 px-4 text-xl placeholder:text-muted-foreground/50 focus-visible:border-primary focus-visible:bg-background focus-visible:ring-2 focus-visible:ring-primary/25 md:text-xl',
        control: 'flex-1 rounded-none border-0 bg-transparent shadow-none focus-visible:ring-0',
        bare: 'border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 dark:bg-transparent',
        title:
          'h-auto border-0 bg-transparent px-0 text-2xl leading-tight font-bold tracking-tight shadow-none focus-visible:ring-0 md:text-3xl dark:bg-transparent',
        search:
          'h-10 rounded-xl border-transparent bg-card pr-8 pl-9 text-sm shadow-sm transition-field hover:shadow focus-visible:border-brand focus-visible:bg-card focus-visible:ring-2 focus-visible:ring-brand/25',
        'search-plain': 'h-10 rounded-xl border-transparent bg-card pr-8 pl-9 text-sm shadow-sm',
        swatch: 'h-9 p-1',
        canvas: 'bg-canvas',
        'canvas-line': 'border-line bg-canvas',
      },
      iconStart: {
        default: 'pl-9',
        sm: 'pl-8',
      },
      iconEnd: {
        default: 'pr-10',
        lg: 'pr-12',
        auth: 'pr-auth-input-pad',
      },
      otp: {
        true: 'text-center tracking-otp',
      },
      align: {
        center: 'text-center',
      },
    },
    defaultVariants: {
      size: 'default',
      variant: 'default',
    },
  },
)

export interface InputProps extends Omit<ComponentProps<'input'>, 'size'>, VariantProps<typeof inputVariants> {}

function Input({ className, type, size, variant, iconStart, iconEnd, otp, align, ...props }: InputProps) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(inputVariants({ size, variant, iconStart, iconEnd, otp, align }), className)}
      {...props}
    />
  )
}

export { Input, inputVariants }
