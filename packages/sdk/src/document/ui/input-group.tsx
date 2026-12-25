import type { ComponentProps } from 'react'

import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'
import { buttonVariants, type ButtonProps } from '@kobato/sdk/document/ui/button'
import { Input } from '@kobato/sdk/document/ui/input'
import { Textarea } from '@kobato/sdk/document/ui/textarea'

function InputGroup({ className, ...props }: ComponentProps<'fieldset'>) {
  return (
    <fieldset
      data-slot="input-group"
      className={cn(
        'group/input-group relative flex h-10 w-full min-w-0 items-center rounded-md border border-input bg-transparent p-0 shadow-xs transition-interactive outline-none',
        'has-[>textarea]:h-auto',
        'has-[>[data-align=inline-start]]:[&>input]:pl-2',
        'has-[>[data-align=inline-end]]:[&>input]:pr-2',
        'has-[>[data-align=block-start]]:h-auto has-[>[data-align=block-start]]:flex-col has-[>[data-align=block-start]]:[&>input]:pb-3',
        'has-[>[data-align=block-end]]:h-auto has-[>[data-align=block-end]]:flex-col has-[>[data-align=block-end]]:[&>input]:pt-3',
        'has-[[data-slot=input-group-control]:focus-visible]:border-ring has-[[data-slot=input-group-control]:focus-visible]:shadow-focus',
        'has-[[data-slot][aria-invalid=true]]:border-destructive',
        className,
      )}
      {...props}
    />
  )
}

const inputGroupAddonVariants = cva(
  "flex h-auto cursor-text items-center justify-center gap-2 py-1.5 text-sm font-medium text-muted-foreground select-none group-data-[disabled=true]/input-group:opacity-50 [&>kbd]:rounded-xs [&>svg:not([class*='size-'])]:size-4",
  {
    variants: {
      align: {
        'inline-start': 'order-first pl-3 has-[>button]:ml-[-0.45rem] has-[>kbd]:ml-[-0.35rem]',
        'inline-end': 'order-last pr-3 has-[>button]:mr-[-0.45rem] has-[>kbd]:mr-[-0.35rem]',
        'block-start':
          'order-first w-full justify-start px-3 pt-3 group-has-[>input]/input-group:pt-2.5 [.border-b]:pb-3',
        'block-end': 'order-last w-full justify-start px-3 pb-3 group-has-[>input]/input-group:pb-2.5 [.border-t]:pt-3',
      },
    },
    defaultVariants: {
      align: 'inline-start',
    },
  },
)

function InputGroupAddon({
  className,
  align = 'inline-start',
  onClick,
  'aria-label': ariaLabel,
  ...props
}: ComponentProps<'button'> & VariantProps<typeof inputGroupAddonVariants>) {
  const isInteractive = onClick !== undefined
  const baseClass = cn(inputGroupAddonVariants({ align }), className)

  if (isInteractive) {
    return (
      <button
        type="button"
        data-slot="input-group-addon"
        data-align={align}
        className={cn('appearance-none border-0 bg-transparent text-left', baseClass)}
        onClick={onClick}
        aria-label={ariaLabel}
        {...props}
      />
    )
  }

  return <span data-slot="input-group-addon" data-align={align} className={baseClass} {...props} />
}

const inputGroupButtonVariants = cva('flex items-center gap-2 text-sm shadow-none', {
  variants: {
    size: {
      xs: "h-6 gap-1 rounded-xs px-2 has-[>svg]:px-2 [&>svg:not([class*='size-'])]:size-3.5",
      sm: 'h-8 gap-1.5 rounded-md px-2.5 has-[>svg]:px-2.5',
      'icon-xs': 'size-6 rounded-xs p-0 has-[>svg]:p-0',
      'icon-sm': 'size-8 p-0 has-[>svg]:p-0',
    },
  },
  defaultVariants: {
    size: 'xs',
  },
})

interface InputGroupButtonProps
  extends
    Omit<ComponentProps<'button'>, 'size'>,
    Pick<ButtonProps, 'variant'>,
    VariantProps<typeof inputGroupButtonVariants> {}

function InputGroupButton({
  className,
  type = 'button',
  variant = 'ghost',
  size = 'xs',
  ...props
}: InputGroupButtonProps) {
  const shared = {
    'data-slot': 'button',
    'data-size': size,
    className: cn(buttonVariants({ variant, size: null }), inputGroupButtonVariants({ size }), className),
    ...props,
  }
  if (type === 'submit') {
    return <button type="submit" {...shared} />
  }
  if (type === 'reset') {
    return <button type="reset" {...shared} />
  }
  return <button type="button" {...shared} />
}

function InputGroupText({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      className={cn(
        "flex items-center gap-2 text-sm text-muted-foreground [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    />
  )
}

function InputGroupInput({ className, ...props }: ComponentProps<typeof Input>) {
  return (
    <Input
      data-slot="input-group-control"
      className={cn(
        'h-full flex-1 rounded-none border-0 bg-transparent shadow-none focus-visible:border-transparent focus-visible:ring-0',
        className,
      )}
      {...props}
    />
  )
}

function InputGroupTextarea({ className, ...props }: ComponentProps<typeof Textarea>) {
  return (
    <Textarea
      data-slot="input-group-control"
      className={cn(
        'flex-1 resize-none rounded-none border-0 bg-transparent py-3 shadow-none focus-visible:border-transparent focus-visible:shadow-none',
        className,
      )}
      {...props}
    />
  )
}

export { InputGroup, InputGroupAddon, InputGroupButton, InputGroupText, InputGroupInput, InputGroupTextarea }
