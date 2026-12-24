import type { ComponentProps } from 'react'

import { AlertDialog as BaseAlertDialog } from '@base-ui/react/alert-dialog'
import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'
import { type ButtonProps, buttonVariants } from '@kobato/sdk/document/ui/button'

function AlertDialog({ ...props }: ComponentProps<typeof BaseAlertDialog.Root>) {
  return <BaseAlertDialog.Root data-slot="alert-dialog" {...props} />
}

function AlertDialogTrigger({ ...props }: ComponentProps<typeof BaseAlertDialog.Trigger>) {
  return <BaseAlertDialog.Trigger data-slot="alert-dialog-trigger" {...props} />
}

function AlertDialogPortal({ ...props }: ComponentProps<typeof BaseAlertDialog.Portal>) {
  return <BaseAlertDialog.Portal data-slot="alert-dialog-portal" {...props} />
}

function AlertDialogBackdrop({ className, ...props }: ComponentProps<typeof BaseAlertDialog.Backdrop>) {
  return (
    <BaseAlertDialog.Backdrop
      data-slot="alert-dialog-backdrop"
      className={cn(
        'fixed inset-0 z-(--z-modal) bg-scrim/80 backdrop-blur-sm transition-all duration-300 ease-out-expo data-ending-style:opacity-0 data-starting-style:opacity-0',
        className,
      )}
      {...props}
    />
  )
}

const alertDialogContentVariants = cva(
  'fixed top-1/2 left-1/2 z-(--z-modal) grid w-full max-w-dialog-viewport -translate-x-1/2 -translate-y-1/2 gap-4 rounded-lg border bg-background p-6 shadow-modal duration-300 ease-out-expo data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0',
  {
    variants: {
      size: {
        default: 'sm:max-w-md',
        sm: 'sm:max-w-sm',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  },
)

export interface AlertDialogContentProps
  extends ComponentProps<typeof BaseAlertDialog.Popup>, VariantProps<typeof alertDialogContentVariants> {}

function AlertDialogContent({ className, children, size, ...props }: AlertDialogContentProps) {
  return (
    <AlertDialogPortal>
      <AlertDialogBackdrop />
      <BaseAlertDialog.Popup
        data-slot="alert-dialog-content"
        className={cn(alertDialogContentVariants({ size }), className)}
        {...props}
      >
        {children}
      </BaseAlertDialog.Popup>
    </AlertDialogPortal>
  )
}

function AlertDialogHeader({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-dialog-header"
      className={cn('flex flex-col gap-2 text-center sm:text-left', className)}
      {...props}
    />
  )
}

const alertDialogFooterVariants = cva('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', {
  variants: {
    spacing: {
      default: '',
      lg: 'mt-4',
    },
  },
  defaultVariants: {
    spacing: 'default',
  },
})

export interface AlertDialogFooterProps extends ComponentProps<'div'>, VariantProps<typeof alertDialogFooterVariants> {}

function AlertDialogFooter({ className, spacing, ...props }: AlertDialogFooterProps) {
  return (
    <div data-slot="alert-dialog-footer" className={cn(alertDialogFooterVariants({ spacing }), className)} {...props} />
  )
}

function AlertDialogTitle({ className, ...props }: ComponentProps<typeof BaseAlertDialog.Title>) {
  return (
    <BaseAlertDialog.Title
      data-slot="alert-dialog-title"
      className={cn('text-lg font-semibold', className)}
      {...props}
    />
  )
}

function AlertDialogDescription({ className, ...props }: ComponentProps<typeof BaseAlertDialog.Description>) {
  return (
    <BaseAlertDialog.Description
      data-slot="alert-dialog-description"
      className={cn('text-sm text-muted-foreground', className)}
      {...props}
    />
  )
}

type AlertDialogActionProps = ComponentProps<typeof BaseAlertDialog.Close> & Pick<ButtonProps, 'variant' | 'size'>

function AlertDialogAction({ className, variant, size, ...props }: AlertDialogActionProps) {
  return (
    <BaseAlertDialog.Close
      data-slot="alert-dialog-action"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  )
}

type AlertDialogCancelProps = ComponentProps<typeof BaseAlertDialog.Close> & Pick<ButtonProps, 'variant' | 'size'>

function AlertDialogCancel({ className, variant, size, ...props }: AlertDialogCancelProps) {
  return (
    <BaseAlertDialog.Close
      data-slot="alert-dialog-cancel"
      className={cn(buttonVariants({ variant: variant ?? 'outline', size }), className)}
      {...props}
    />
  )
}

export {
  AlertDialog,
  AlertDialogAction,
  AlertDialogBackdrop,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPortal,
  AlertDialogTitle,
  AlertDialogTrigger,
}
