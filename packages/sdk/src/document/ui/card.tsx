import type { ComponentProps } from 'react'

import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'

const cardVariants = cva('flex flex-col rounded-xl border bg-card text-card-foreground', {
  variants: {
    gap: {
      default: 'gap-6',
      sm: 'gap-2',
      md: 'gap-4',
      none: 'gap-0',
    },
    padding: {
      default: 'py-6',
      compact: 'px-4 py-3',
      md: 'py-4',
      lg: 'py-5',
      'none-y': 'py-0',
      none: 'p-0',
    },
    height: {
      panel: 'lg:h-card-panel',
    },
    clip: {
      true: 'overflow-hidden',
    },
    fill: {
      true: 'h-full',
    },
  },
  defaultVariants: {
    gap: 'default',
    padding: 'default',
  },
})

export interface CardProps extends ComponentProps<'div'>, VariantProps<typeof cardVariants> {}

function Card({ className, gap, padding, height, clip, fill, ...props }: CardProps) {
  return (
    <div data-slot="card" className={cn(cardVariants({ gap, padding, height, clip, fill }), className)} {...props} />
  )
}

const cardHeaderVariants = cva('@container/card-header grid auto-rows-min items-start gap-1.5 px-6 [.border-b]:pb-6', {
  variants: {
    layout: {
      default: '',
      row: 'flex flex-row items-center justify-between',
    },
    padding: {
      default: '',
      compact: 'pb-2',
    },
  },
  defaultVariants: {
    layout: 'default',
    padding: 'default',
  },
})

export interface CardHeaderProps extends ComponentProps<'div'>, VariantProps<typeof cardHeaderVariants> {}

function CardHeader({ className, layout, padding, ...props }: CardHeaderProps) {
  return <div data-slot="card-header" className={cn(cardHeaderVariants({ layout, padding }), className)} {...props} />
}

const cardTitleVariants = cva('leading-none font-semibold', {
  variants: {
    size: {
      default: '',
      base: 'text-base',
      sm: 'text-sm',
    },
    weight: {
      semibold: '',
      medium: 'font-medium',
    },
  },
  defaultVariants: {
    size: 'default',
    weight: 'semibold',
  },
})

export interface CardTitleProps extends ComponentProps<'div'>, VariantProps<typeof cardTitleVariants> {}

function CardTitle({ className, size, weight, ...props }: CardTitleProps) {
  return <div data-slot="card-title" className={cn(cardTitleVariants({ size, weight }), className)} {...props} />
}

function CardDescription({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="card-description" className={cn('text-sm text-muted-foreground', className)} {...props} />
}

function CardAction({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-action"
      className={cn('col-start-2 row-span-2 row-start-1 self-start justify-self-end', className)}
      {...props}
    />
  )
}

const cardContentVariants = cva('', {
  variants: {
    layout: {
      default: '',
      stack: 'flex flex-col gap-4',
      'stack-md': 'flex flex-col gap-3',
      'stack-sm': 'flex flex-col gap-2',
      'stack-xs': 'flex flex-col gap-1.5',
      grid: 'grid gap-4',
      'grid-sm': 'grid gap-3',
      divided: 'divide-y divide-border',
      canvas: 'relative min-h-64 flex-1',
    },
    align: {
      center: 'items-center text-center',
    },
    padding: {
      default: 'px-6',
      none: 'p-0',
      compact: 'px-4 pb-4',
      sm: 'px-2 pb-3',
    },
    text: {
      sm: 'text-sm',
    },
    tone: {
      muted: 'text-muted-foreground',
    },
  },
  defaultVariants: {
    layout: 'default',
    padding: 'default',
  },
})

export interface CardContentProps extends ComponentProps<'div'>, VariantProps<typeof cardContentVariants> {}

function CardContent({ className, layout, align, padding, text, tone, ...props }: CardContentProps) {
  return (
    <div
      data-slot="card-content"
      className={cn(cardContentVariants({ layout, align, padding, text, tone }), className)}
      {...props}
    />
  )
}

const cardFooterVariants = cva('flex items-center px-6 [.border-t]:pt-6', {
  variants: {
    wrap: {
      true: 'flex-wrap gap-2',
    },
  },
})

export interface CardFooterProps extends ComponentProps<'div'>, VariantProps<typeof cardFooterVariants> {}

function CardFooter({ className, wrap, ...props }: CardFooterProps) {
  return <div data-slot="card-footer" className={cn(cardFooterVariants({ wrap }), className)} {...props} />
}

export { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle }
