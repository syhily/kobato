import type { ComponentProps } from 'react'

import { useRender } from '@base-ui/react/use-render'
import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'

const badgeVariants = cva(
  'inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-md border text-xs font-medium whitespace-nowrap transition-interactive focus-visible:border-ring focus-visible:shadow-focus [&>svg]:pointer-events-none [&>svg]:size-3',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground [a&]:hover:bg-primary/90',
        secondary: 'border-transparent bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/90',
        destructive: 'border-transparent bg-destructive text-white [a&]:hover:bg-destructive/90',
        outline: 'text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground',
        success: 'border-status-success-border bg-status-success-bg text-status-success-fg',
        info: 'border-status-info-border bg-status-info-bg text-status-info-fg',
        warn: 'border-status-warn-border bg-status-warn-bg text-status-warn-fg',
        error: 'border-status-error-border bg-status-error-bg text-status-error-fg',
        'success-soft': 'border-transparent bg-status-success-bg text-status-success-fg',
        'info-soft': 'border-transparent bg-status-info-bg text-status-info-fg',
        'warn-soft': 'border-transparent bg-status-warn-bg text-status-warn-fg',
        'error-soft': 'border-transparent bg-status-error-bg text-status-error-fg',
        quiet: 'text-muted-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground',
        'destructive-outline':
          'border-destructive/50 text-destructive [a&]:hover:bg-accent [a&]:hover:text-accent-foreground',
        custom: 'border-transparent bg-(--badge-bg) text-(--badge-fg)',
      },
      size: {
        default: 'px-2 py-0.5',
        sm: 'px-1.5 py-0 font-normal',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

export interface BadgeProps extends ComponentProps<'span'>, VariantProps<typeof badgeVariants> {
  render?: useRender.RenderProp
}

function Badge({ className, variant, size, render, ...props }: BadgeProps) {
  return useRender({
    render: render ?? <span />,
    props: {
      'data-slot': 'badge',
      className: cn(badgeVariants({ variant, size }), className),
      ...props,
    },
  })
}

export { Badge }
