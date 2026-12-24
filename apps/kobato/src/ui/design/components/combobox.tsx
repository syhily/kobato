import type { ComponentProps, ReactNode } from 'react'

import { Combobox as BaseCombobox } from '@base-ui/react/combobox'
import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { CheckIcon, ChevronDownIcon, SearchIcon } from 'lucide-react'

function Combobox<Value>(props: ComponentProps<typeof BaseCombobox.Root<Value, false>>) {
  return <BaseCombobox.Root data-slot="combobox" {...props} />
}

function ComboboxValue({ ...props }: ComponentProps<typeof BaseCombobox.Value>) {
  return <BaseCombobox.Value data-slot="combobox-value" {...props} />
}

const comboboxTriggerVariants = cva(
  "flex w-fit items-center justify-between gap-2 rounded-md border border-line-muted bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs transition-interactive outline-none focus-visible:border-ring focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-50 data-popup-open:border-ring data-popup-open:shadow-focus data-[size=default]:h-9 data-[size=sm]:h-8 *:data-[slot=combobox-value]:flex *:data-[slot=combobox-value]:items-center *:data-[slot=combobox-value]:gap-2 *:data-[slot=combobox-value]:overflow-hidden [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='text-'])]:text-muted-foreground [&_svg:not([class*=size-])]:size-4",
  {
    variants: {
      variant: {
        default: '',
        embedded: 'h-full border-0 px-3 shadow-none data-popup-open:ring-0',
      },
      full: {
        true: 'w-full',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)

export interface ComboboxTriggerProps
  extends ComponentProps<typeof BaseCombobox.Trigger>, VariantProps<typeof comboboxTriggerVariants> {
  size?: 'sm' | 'default'
}

function ComboboxTrigger({ className, size = 'default', variant, full, children, ...props }: ComboboxTriggerProps) {
  return (
    <BaseCombobox.Trigger
      data-slot="combobox-trigger"
      data-size={size}
      className={cn(comboboxTriggerVariants({ variant, full }), className)}
      {...props}
    >
      {children}
      <BaseCombobox.Icon>
        <ChevronDownIcon className="size-4 opacity-50" />
      </BaseCombobox.Icon>
    </BaseCombobox.Trigger>
  )
}

interface ComboboxContentProps<Item = unknown> extends Omit<ComponentProps<typeof BaseCombobox.Popup>, 'children'> {
  align?: 'start' | 'center' | 'end'
  sideOffset?: number
  inputPlaceholder?: string
  emptyMessage?: string
  children: (item: Item, index: number) => ReactNode
}

function ComboboxContent<Item>({
  className,
  children,
  align = 'start',
  sideOffset,
  inputPlaceholder,
  emptyMessage,
  ...props
}: ComboboxContentProps<Item>) {
  const { t } = useI18n()
  const placeholder = inputPlaceholder ?? t('common.combobox.placeholder')
  const empty = emptyMessage ?? t('common.combobox.empty')
  return (
    <BaseCombobox.Portal>
      <BaseCombobox.Positioner align={align} sideOffset={sideOffset ?? 4} className="z-(--z-modal)">
        <BaseCombobox.Popup
          data-slot="combobox-content"
          className={cn(
            'relative z-(--z-modal) flex max-h-(--available-height) min-w-(--anchor-width) origin-(--transform-origin) flex-col overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-popover transition-all duration-250 ease-out-expo data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0',
            className,
          )}
          {...props}
        >
          <div className="flex items-center gap-2 border-b px-3 py-2">
            <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
            <BaseCombobox.Input
              placeholder={placeholder}
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>
          <BaseCombobox.Empty className="text-center text-sm text-muted-foreground not-empty:px-3 not-empty:py-6">
            {empty}
          </BaseCombobox.Empty>
          <BaseCombobox.List className="flex max-h-combobox-list flex-col gap-0.5 overflow-y-auto p-1">
            {children}
          </BaseCombobox.List>
        </BaseCombobox.Popup>
      </BaseCombobox.Positioner>
    </BaseCombobox.Portal>
  )
}

function ComboboxItem({ className, children, ...props }: ComponentProps<typeof BaseCombobox.Item>) {
  return (
    <BaseCombobox.Item
      data-slot="combobox-item"
      className={cn(
        "relative flex w-full cursor-default items-center gap-2 rounded-sm py-1.5 pr-8 pl-2 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-accent data-highlighted:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='text-'])]:text-muted-foreground [&_svg:not([class*=size-])]:size-4",
        className,
      )}
      {...props}
    >
      {children}
      <span className="absolute right-2 flex size-3.5 items-center justify-center">
        <BaseCombobox.ItemIndicator>
          <CheckIcon className="size-4" />
        </BaseCombobox.ItemIndicator>
      </span>
    </BaseCombobox.Item>
  )
}

export { Combobox, ComboboxContent, ComboboxItem, ComboboxTrigger, ComboboxValue }
