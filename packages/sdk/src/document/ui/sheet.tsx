import type { ComponentProps } from 'react'

import { Dialog as BaseDialog } from '@base-ui/react/dialog'
import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { XIcon } from 'lucide-react'

function Sheet({ ...props }: ComponentProps<typeof BaseDialog.Root>) {
  return <BaseDialog.Root data-slot="sheet" {...props} />
}

function SheetTrigger({ ...props }: ComponentProps<typeof BaseDialog.Trigger>) {
  return <BaseDialog.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({ ...props }: ComponentProps<typeof BaseDialog.Close>) {
  return <BaseDialog.Close data-slot="sheet-close" {...props} />
}

function SheetPortal({ ...props }: ComponentProps<typeof BaseDialog.Portal>) {
  return <BaseDialog.Portal data-slot="sheet-portal" {...props} />
}

function SheetBackdrop({ className, ...props }: ComponentProps<typeof BaseDialog.Backdrop>) {
  return (
    <BaseDialog.Backdrop
      data-slot="sheet-backdrop"
      className={cn(
        'fixed inset-0 z-(--z-modal) bg-scrim/80 backdrop-blur-sm transition-all duration-350 ease-out-expo data-ending-style:opacity-0 data-starting-style:opacity-0',
        className,
      )}
      {...props}
    />
  )
}

const sideClasses = {
  right:
    'inset-y-0 right-0 h-full w-3/4 border-l sm:max-w-sm data-[starting-style]:translate-x-full data-[ending-style]:translate-x-full',
  left: 'inset-y-0 left-0 h-full w-3/4 border-r sm:max-w-sm data-[starting-style]:-translate-x-full data-[ending-style]:-translate-x-full',
  top: 'inset-x-0 top-0 h-auto border-b data-[starting-style]:-translate-y-full data-[ending-style]:-translate-y-full',
  bottom:
    'inset-x-0 bottom-0 h-auto border-t data-[starting-style]:translate-y-full data-[ending-style]:translate-y-full',
} as const

const sheetContentVariants = cva('', {
  variants: {
    variant: {
      default: '',
      sidebar: 'w-sidebar-drawer max-w-96 border-r-0 bg-sidebar p-0 text-sidebar-foreground',
    },
    size: {
      default: '',
      md: 'sm:max-w-md',
      lg: 'sm:max-w-140',
      xl: 'sm:max-w-160',
    },
    bare: {
      true: 'gap-0 p-0',
    },
    full: {
      true: 'w-full',
    },
    scrollable: {
      true: 'min-h-0',
    },
  },
  defaultVariants: {
    variant: 'default',
    size: 'default',
  },
})

export interface SheetContentProps
  extends ComponentProps<typeof BaseDialog.Popup>, VariantProps<typeof sheetContentVariants> {
  side?: keyof typeof sideClasses
}

function SheetContent({
  className,
  children,
  side = 'right',
  variant,
  size,
  bare,
  full,
  scrollable,
  ...props
}: SheetContentProps) {
  const { t } = useI18n()
  return (
    <SheetPortal>
      <SheetBackdrop />
      <BaseDialog.Popup
        data-slot="sheet-content"
        data-side={side}
        className={cn(
          'fixed z-(--z-modal) flex flex-col gap-4 bg-background shadow-modal transition-all duration-350 ease-out-expo',
          sideClasses[side],
          sheetContentVariants({ variant, size, bare, full, scrollable }),
          className,
        )}
        {...props}
      >
        {children}
        <BaseDialog.Close
          data-slot="sheet-close-button"
          className="absolute top-4 right-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 focus-visible:shadow-focus focus-visible:outline-none disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4"
        >
          <XIcon />
          <span className="sr-only">{t('common.action.close')}</span>
        </BaseDialog.Close>
      </BaseDialog.Popup>
    </SheetPortal>
  )
}

const sheetHeaderVariants = cva('flex flex-col gap-1.5 p-4', {
  variants: {
    variant: {
      default: '',
      bar: 'flex-row items-center gap-2 border-b pr-12',
    },
    separated: {
      true: 'border-b',
    },
    pinned: {
      true: 'shrink-0',
    },
  },
  defaultVariants: {
    variant: 'default',
  },
})

export interface SheetHeaderProps extends ComponentProps<'div'>, VariantProps<typeof sheetHeaderVariants> {}

function SheetHeader({ className, variant, separated, pinned, ...props }: SheetHeaderProps) {
  return (
    <div
      data-slot="sheet-header"
      className={cn(sheetHeaderVariants({ variant, separated, pinned }), className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="sheet-footer" className={cn('mt-auto flex flex-col gap-2 p-4', className)} {...props} />
}

const sheetTitleVariants = cva('font-semibold text-foreground', {
  variants: {
    size: {
      default: '',
      base: 'text-base',
    },
  },
  defaultVariants: {
    size: 'default',
  },
})

export interface SheetTitleProps
  extends ComponentProps<typeof BaseDialog.Title>, VariantProps<typeof sheetTitleVariants> {}

function SheetTitle({ className, size, ...props }: SheetTitleProps) {
  return <BaseDialog.Title data-slot="sheet-title" className={cn(sheetTitleVariants({ size }), className)} {...props} />
}

function SheetDescription({ className, ...props }: ComponentProps<typeof BaseDialog.Description>) {
  return (
    <BaseDialog.Description
      data-slot="sheet-description"
      className={cn('text-sm text-muted-foreground', className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetBackdrop,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPortal,
  SheetTitle,
  SheetTrigger,
}
