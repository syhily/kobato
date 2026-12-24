import type { ComponentProps } from 'react'

import { Dialog as BaseDialog } from '@base-ui/react/dialog'
import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { XIcon } from 'lucide-react'

function Dialog({ ...props }: ComponentProps<typeof BaseDialog.Root>) {
  return <BaseDialog.Root data-slot="dialog" {...props} />
}

function DialogTrigger({ ...props }: ComponentProps<typeof BaseDialog.Trigger>) {
  return <BaseDialog.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: ComponentProps<typeof BaseDialog.Portal>) {
  return <BaseDialog.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: ComponentProps<typeof BaseDialog.Close>) {
  return <BaseDialog.Close data-slot="dialog-close" {...props} />
}

function DialogBackdrop({ className, ...props }: ComponentProps<typeof BaseDialog.Backdrop>) {
  return (
    <BaseDialog.Backdrop
      data-slot="dialog-backdrop"
      className={cn(
        'fixed inset-0 z-(--z-modal) bg-scrim/80 backdrop-blur-sm transition-all duration-300 ease-out-expo data-ending-style:opacity-0 data-starting-style:opacity-0',
        className,
      )}
      {...props}
    />
  )
}

const dialogContentVariants = cva(
  'fixed top-1/2 left-1/2 z-(--z-modal) w-full max-w-dialog-viewport -translate-x-1/2 -translate-y-1/2 overscroll-contain rounded-lg border bg-background p-6 shadow-modal duration-300 ease-out-expo focus:outline-none data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0',
  {
    variants: {
      size: {
        default: 'sm:max-w-md',
        sm: 'sm:max-w-sm',
        lg: 'sm:max-w-lg',
        xl: 'sm:max-w-xl',
        '2xl': 'sm:max-w-2xl',
        '3xl': 'sm:max-w-3xl',
        fit: 'sm:max-w-fit',
        popup: 'sm:max-w-popup-md',
      },
      width: {
        '2xl': 'max-w-2xl',
        '3xl': 'max-w-3xl',
        '5xl': 'max-w-5xl',
      },
      height: {
        viewport: 'max-h-dialog-max-h',
        screen: 'max-h-dialog-screen',
        fixed: 'h-dialog-tall max-h-160',
        bounded: 'max-h-dialog-tall',
      },
      bare: {
        true: 'gap-0 p-0',
      },
      layout: {
        grid: 'grid gap-4',
        column: 'flex flex-col',
      },
      overflow: {
        auto: 'overflow-y-auto',
        hidden: 'overflow-hidden',
      },
      position: {
        center: '',
        top: 'top-dialog-top translate-y-0',
      },
      chrome: {
        default: '',
        palette: 'overflow-hidden rounded-xl border-0 p-0 shadow-2xl',
        viewer:
          'h-dvh max-h-dvh w-dvw max-w-dvw gap-0 overflow-hidden rounded-none border-0 p-0 sm:h-auto sm:max-h-dialog-viewer sm:rounded-xl sm:border',
      },
    },
    defaultVariants: {
      size: 'default',
      layout: 'grid',
      overflow: 'auto',
      position: 'center',
      chrome: 'default',
    },
  },
)

export interface DialogContentProps
  extends ComponentProps<typeof BaseDialog.Popup>, VariantProps<typeof dialogContentVariants> {
  showCloseButton?: boolean
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  size,
  width,
  height,
  bare,
  layout,
  overflow,
  position,
  chrome,
  ...props
}: DialogContentProps) {
  const { t } = useI18n()
  return (
    <DialogPortal>
      <DialogBackdrop />
      <BaseDialog.Popup
        data-slot="dialog-content"
        className={cn(
          dialogContentVariants({ size, width, height, bare, layout, overflow, position, chrome }),
          className,
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <BaseDialog.Close
            data-slot="dialog-close"
            className="absolute top-4 right-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 focus-visible:shadow-focus focus-visible:outline-none disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4"
          >
            <XIcon />
            <span className="sr-only">{t('common.action.close')}</span>
          </BaseDialog.Close>
        )}
      </BaseDialog.Popup>
    </DialogPortal>
  )
}

const dialogHeaderVariants = cva('flex flex-col gap-2 text-center sm:text-left', {
  variants: {
    separated: {
      true: 'border-b',
    },
    padding: {
      default: '',
      sm: 'px-6 py-4',
      responsive: 'px-4 pt-4 sm:px-6 sm:pt-6',
    },
    pinned: {
      true: 'shrink-0',
    },
  },
})

export interface DialogHeaderProps extends ComponentProps<'div'>, VariantProps<typeof dialogHeaderVariants> {}

function DialogHeader({ className, separated, padding, pinned, ...props }: DialogHeaderProps) {
  return (
    <div
      data-slot="dialog-header"
      className={cn(dialogHeaderVariants({ separated, padding, pinned }), className)}
      {...props}
    />
  )
}

const dialogFooterVariants = cva('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', {
  variants: {
    span: {
      sm: 'sm:col-span-2',
      md: 'md:col-span-2',
    },
    separated: {
      true: 'border-t',
    },
    padding: {
      default: '',
      sm: 'px-6 py-3',
      responsive: 'px-4 py-3 sm:px-6 sm:py-4',
    },
    align: {
      end: '',
      between: 'sm:justify-between',
    },
    pinned: {
      true: 'shrink-0',
    },
    full: {
      true: 'w-full',
    },
  },
  defaultVariants: {
    align: 'end',
  },
})

export interface DialogFooterProps extends ComponentProps<'div'>, VariantProps<typeof dialogFooterVariants> {}

function DialogFooter({ className, span, separated, padding, align, pinned, full, ...props }: DialogFooterProps) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(dialogFooterVariants({ span, separated, padding, align, pinned, full }), className)}
      {...props}
    />
  )
}

const dialogTitleVariants = cva('leading-none font-semibold', {
  variants: {
    size: {
      default: 'text-lg',
      adaptive: 'text-base sm:text-lg',
    },
    truncate: {
      true: 'truncate',
    },
    visuallyHidden: {
      true: 'sr-only',
    },
  },
  defaultVariants: {
    size: 'default',
  },
})

export interface DialogTitleProps
  extends ComponentProps<typeof BaseDialog.Title>, VariantProps<typeof dialogTitleVariants> {}

function DialogTitle({ className, size, truncate, visuallyHidden, ...props }: DialogTitleProps) {
  return (
    <BaseDialog.Title
      data-slot="dialog-title"
      className={cn(dialogTitleVariants({ size, truncate, visuallyHidden }), className)}
      {...props}
    />
  )
}

const dialogDescriptionVariants = cva('text-muted-foreground', {
  variants: {
    size: {
      default: 'text-sm',
      adaptive: 'text-xs sm:text-sm',
    },
    truncate: {
      true: 'truncate',
    },
  },
  defaultVariants: {
    size: 'default',
  },
})

export interface DialogDescriptionProps
  extends ComponentProps<typeof BaseDialog.Description>, VariantProps<typeof dialogDescriptionVariants> {}

function DialogDescription({ className, size, truncate, ...props }: DialogDescriptionProps) {
  return (
    <BaseDialog.Description
      data-slot="dialog-description"
      className={cn(dialogDescriptionVariants({ size, truncate }), className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
