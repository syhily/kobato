import type { ComponentProps } from 'react'

import { cn } from '@/ui/design/lib/cn'
import { cva, type VariantProps } from '@/ui/design/lib/cva'

const skeletonVariants = cva('animate-pulse rounded-md bg-accent', {
  variants: {
    radius: {
      default: '',
      sm: 'rounded-sm',
      xl: 'rounded-xl',
      full: 'rounded-full',
      none: 'rounded-none',
    },
    fill: {
      true: 'size-full',
    },
  },
})

export interface SkeletonProps extends ComponentProps<'div'>, VariantProps<typeof skeletonVariants> {}

function Skeleton({ className, radius, fill, ...props }: SkeletonProps) {
  return <div data-slot="skeleton" className={cn(skeletonVariants({ radius, fill }), className)} {...props} />
}

export { Skeleton }
