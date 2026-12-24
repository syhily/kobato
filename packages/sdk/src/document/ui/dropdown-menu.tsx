import type { ComponentProps } from 'react'

import { Menu as BaseMenu } from '@base-ui/react/menu'
import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'
import { CheckIcon, ChevronRightIcon, CircleIcon } from 'lucide-react'

function DropdownMenu({ ...props }: ComponentProps<typeof BaseMenu.Root>) {
  return <BaseMenu.Root data-slot="dropdown-menu" loopFocus highlightItemOnHover {...props} />
}

function DropdownMenuPortal({ ...props }: ComponentProps<typeof BaseMenu.Portal>) {
  return <BaseMenu.Portal data-slot="dropdown-menu-portal" {...props} />
}

function DropdownMenuTrigger({ ...props }: ComponentProps<typeof BaseMenu.Trigger>) {
  return <BaseMenu.Trigger data-slot="dropdown-menu-trigger" {...props} />
}

const dropdownMenuContentVariants = cva(
  'z-(--z-modal) max-h-(--available-height) min-w-32 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-popover transition-all duration-250 ease-out-expo data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0',
  {
    variants: {
      width: {
        default: '',
        xs: 'w-32',
        sm: 'w-40',
        anchor: 'min-w-(--anchor-width)',
      },
      padding: {
        default: '',
        roomy: 'px-3 pt-3',
      },
    },
    defaultVariants: {
      width: 'default',
      padding: 'default',
    },
  },
)

export interface DropdownMenuContentProps
  extends ComponentProps<typeof BaseMenu.Popup>, VariantProps<typeof dropdownMenuContentVariants> {
  sideOffset?: number
  align?: 'start' | 'center' | 'end'
}

function DropdownMenuContent({
  className,
  children,
  sideOffset = 4,
  align = 'start',
  width,
  padding,
  ...props
}: DropdownMenuContentProps) {
  return (
    <DropdownMenuPortal>
      <BaseMenu.Positioner sideOffset={sideOffset} align={align} className="z-(--z-modal)">
        <BaseMenu.Popup
          data-slot="dropdown-menu-content"
          className={cn(dropdownMenuContentVariants({ width, padding }), className)}
          {...props}
        >
          <DropdownMenuGroup>{children}</DropdownMenuGroup>
        </BaseMenu.Popup>
      </BaseMenu.Positioner>
    </DropdownMenuPortal>
  )
}

function DropdownMenuGroup({ ...props }: ComponentProps<typeof BaseMenu.Group>) {
  return <BaseMenu.Group data-slot="dropdown-menu-group" {...props} />
}

const dropdownMenuItemVariants = cva(
  "relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-accent data-highlighted:text-accent-foreground data-inset:pl-8 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='text-'])]:text-muted-foreground [&_svg:not([class*=size-])]:size-4 data-[variant=destructive]:*:[svg]:text-destructive!",
  {
    variants: {
      size: {
        default: '',
        lg: 'my-0.5 rounded-xl px-3 py-2 text-sm',
      },
      tone: {
        default: '',
        muted: 'text-ink-3',
      },
    },
    defaultVariants: {
      size: 'default',
      tone: 'default',
    },
  },
)

export interface DropdownMenuItemProps
  extends ComponentProps<typeof BaseMenu.Item>, VariantProps<typeof dropdownMenuItemVariants> {
  inset?: boolean
  variant?: 'default' | 'destructive'
}

function DropdownMenuItem({ className, inset, variant = 'default', size, tone, ...props }: DropdownMenuItemProps) {
  return (
    <BaseMenu.Item
      data-slot="dropdown-menu-item"
      data-inset={inset}
      data-variant={variant}
      className={cn(dropdownMenuItemVariants({ size, tone }), className)}
      {...props}
    />
  )
}

function DropdownMenuCheckboxItem({ className, children, ...props }: ComponentProps<typeof BaseMenu.CheckboxItem>) {
  return (
    <BaseMenu.CheckboxItem
      data-slot="dropdown-menu-checkbox-item"
      className={cn(
        'relative flex cursor-default items-center gap-2 rounded-sm py-1.5 pr-2 pl-8 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4',
        className,
      )}
      {...props}
    >
      <span className="pointer-events-none absolute left-2 flex size-3.5 items-center justify-center">
        <BaseMenu.CheckboxItemIndicator>
          <CheckIcon className="size-4" />
        </BaseMenu.CheckboxItemIndicator>
      </span>
      {children}
    </BaseMenu.CheckboxItem>
  )
}

function DropdownMenuRadioGroup({ ...props }: ComponentProps<typeof BaseMenu.RadioGroup>) {
  return <BaseMenu.RadioGroup data-slot="dropdown-menu-radio-group" {...props} />
}

function DropdownMenuRadioItem({ className, children, ...props }: ComponentProps<typeof BaseMenu.RadioItem>) {
  return (
    <BaseMenu.RadioItem
      data-slot="dropdown-menu-radio-item"
      className={cn(
        'relative flex cursor-default items-center gap-2 rounded-sm py-1.5 pr-2 pl-8 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-accent data-highlighted:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4',
        className,
      )}
      {...props}
    >
      <span className="pointer-events-none absolute left-2 flex size-3.5 items-center justify-center">
        <BaseMenu.RadioItemIndicator>
          <CircleIcon className="size-2 fill-current" />
        </BaseMenu.RadioItemIndicator>
      </span>
      {children}
    </BaseMenu.RadioItem>
  )
}

const dropdownMenuLabelVariants = cva('px-2 py-1.5 text-sm font-medium data-inset:pl-8', {
  variants: {
    variant: {
      default: '',
      media: 'flex items-center gap-3 rounded-xl p-3',
      stack: 'flex flex-col gap-0.5',
    },
  },
  defaultVariants: {
    variant: 'default',
  },
})

export interface DropdownMenuLabelProps
  extends ComponentProps<typeof BaseMenu.GroupLabel>, VariantProps<typeof dropdownMenuLabelVariants> {
  inset?: boolean
}

function DropdownMenuLabel({ className, inset, variant, ...props }: DropdownMenuLabelProps) {
  return (
    <BaseMenu.GroupLabel
      data-slot="dropdown-menu-label"
      data-inset={inset}
      className={cn(dropdownMenuLabelVariants({ variant }), className)}
      {...props}
    />
  )
}

const dropdownMenuSeparatorVariants = cva('-mx-1 my-1 h-px bg-border', {
  variants: {
    spacing: {
      default: '',
      loose: 'my-2',
    },
  },
  defaultVariants: {
    spacing: 'default',
  },
})

export interface DropdownMenuSeparatorProps
  extends ComponentProps<typeof BaseMenu.Separator>, VariantProps<typeof dropdownMenuSeparatorVariants> {}

function DropdownMenuSeparator({ className, spacing, ...props }: DropdownMenuSeparatorProps) {
  return (
    <BaseMenu.Separator
      data-slot="dropdown-menu-separator"
      className={cn(dropdownMenuSeparatorVariants({ spacing }), className)}
      {...props}
    />
  )
}

function DropdownMenuShortcut({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      data-slot="dropdown-menu-shortcut"
      className={cn('ml-auto text-xs tracking-widest text-muted-foreground', className)}
      {...props}
    />
  )
}

function DropdownMenuSub({ ...props }: ComponentProps<typeof BaseMenu.SubmenuRoot>) {
  return <BaseMenu.SubmenuRoot data-slot="dropdown-menu-sub" {...props} />
}

function DropdownMenuSubTrigger({
  className,
  inset,
  children,
  ...props
}: ComponentProps<typeof BaseMenu.SubmenuTrigger> & { inset?: boolean }) {
  return (
    <BaseMenu.SubmenuTrigger
      data-slot="dropdown-menu-sub-trigger"
      data-inset={inset}
      className={cn(
        'flex cursor-default items-center rounded-sm px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-inset:pl-8 data-popup-open:bg-accent data-popup-open:text-accent-foreground',
        className,
      )}
      {...props}
    >
      {children}
      <ChevronRightIcon className="ml-auto size-4" />
    </BaseMenu.SubmenuTrigger>
  )
}

function DropdownMenuSubContent({ className, children, ...props }: ComponentProps<typeof BaseMenu.Popup>) {
  return (
    <BaseMenu.Portal>
      <BaseMenu.Positioner className="z-(--z-modal)">
        <BaseMenu.Popup
          data-slot="dropdown-menu-sub-content"
          className={cn(
            'z-(--z-modal) min-w-32 origin-(--transform-origin) overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-popover transition-all duration-250 ease-out-expo data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0',
            className,
          )}
          {...props}
        >
          {children}
        </BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  )
}

export {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
}
