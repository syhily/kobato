import type { ComponentProps } from 'react'

import { Avatar as BaseAvatar } from '@base-ui/react/avatar'
import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'
import { useState } from 'react'

type AvatarLoadingStatus = 'idle' | 'loading' | 'loaded' | 'error'

const avatarVariants = cva('relative flex shrink-0 overflow-hidden rounded-full', {
  variants: {
    size: {
      default: 'size-8',
      lg: 'size-10',
      xl: 'size-20',
    },
  },
  defaultVariants: {
    size: 'default',
  },
})

export interface AvatarProps extends ComponentProps<typeof BaseAvatar.Root>, VariantProps<typeof avatarVariants> {}

function Avatar({ className, size, ...props }: AvatarProps) {
  return <BaseAvatar.Root data-slot="avatar" className={cn(avatarVariants({ size }), className)} {...props} />
}

function AvatarSkeleton({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      data-slot="avatar-skeleton"
      aria-hidden="true"
      className={cn('pointer-events-none absolute inset-0 animate-pulse rounded-full bg-accent', className)}
      {...props}
    />
  )
}

function AvatarImage({ className, onLoadingStatusChange, ...props }: ComponentProps<typeof BaseAvatar.Image>) {
  const [loadState, setLoadState] = useState<AvatarLoadingStatus>('idle')
  return (
    <>
      <BaseAvatar.Image
        data-slot="avatar-image"
        className={cn('aspect-square size-full', className)}
        onLoadingStatusChange={(next) => {
          setLoadState(next)
          onLoadingStatusChange?.(next)
        }}
        {...props}
      />
      {(loadState === 'idle' || loadState === 'loading') && <AvatarSkeleton />}
    </>
  )
}

const avatarFallbackVariants = cva('flex size-full items-center justify-center rounded-full bg-muted', {
  variants: {
    variant: {
      default: '',
      muted: 'text-muted-foreground',
      primary: 'bg-primary text-primary-foreground',
    },
    size: {
      default: '',
      xs: 'text-xs',
      sm: 'text-sm',
      lg: 'text-lg',
    },
    weight: {
      default: '',
      semibold: 'font-semibold',
    },
  },
  defaultVariants: {
    variant: 'default',
    size: 'default',
    weight: 'default',
  },
})

export interface AvatarFallbackProps
  extends ComponentProps<typeof BaseAvatar.Fallback>, VariantProps<typeof avatarFallbackVariants> {}

function AvatarFallback({ className, variant, size, weight, 'aria-label': ariaLabel, ...props }: AvatarFallbackProps) {
  return (
    <BaseAvatar.Fallback
      data-slot="avatar-fallback"
      className={cn(avatarFallbackVariants({ variant, size, weight }), className)}
      aria-hidden={ariaLabel ? undefined : true}
      aria-label={ariaLabel}
      {...props}
    />
  )
}

export { Avatar, AvatarFallback, AvatarImage, AvatarSkeleton }
