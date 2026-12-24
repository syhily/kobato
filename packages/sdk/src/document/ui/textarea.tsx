import type { ComponentProps } from 'react'

import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'

const textareaVariants = cva(
  'flex field-sizing-content w-full rounded-sm border border-line-muted bg-transparent px-3 py-2 text-base transition-interactive outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive md:text-sm',
  {
    variants: {
      size: {
        default: 'min-h-16',
        compact: 'min-h-10 resize-none',
      },
      variant: {
        default: '',
        control: 'flex-1 resize-none rounded-none border-0 bg-transparent py-3 shadow-none focus-visible:ring-0',
        editor: 'min-h-24 rounded-none border-0 focus-visible:border-transparent focus-visible:shadow-none',
        canvas: 'bg-canvas',
      },
    },
    defaultVariants: {
      size: 'default',
      variant: 'default',
    },
  },
)

export interface TextareaProps extends ComponentProps<'textarea'>, VariantProps<typeof textareaVariants> {}

function Textarea({ className, size, variant, ...props }: TextareaProps) {
  return <textarea data-slot="textarea" className={cn(textareaVariants({ size, variant }), className)} {...props} />
}

export { Textarea, textareaVariants }
