import type { ComponentProps } from 'react'

import { Popover as BasePopover } from '@base-ui/react/popover'
import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'

function Popover({ ...props }: ComponentProps<typeof BasePopover.Root>) {
  return <BasePopover.Root data-slot="popover" {...props} />
}

function PopoverTrigger({ ...props }: ComponentProps<typeof BasePopover.Trigger>) {
  return <BasePopover.Trigger data-slot="popover-trigger" {...props} />
}

const popoverContentVariants = cva(
  'z-(--z-modal) origin-(--transform-origin) rounded-md border bg-popover text-popover-foreground shadow-popover transition-all duration-250 ease-out-expo outline-none data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0',
  {
    variants: {
      width: {
        default: 'w-72',
        auto: 'w-auto',
        xs: 'w-32',
        sm: 'w-44',
        md: 'w-52',
        lg: 'w-56',
        xl: 'w-64',
        max: 'w-max',
        hint: 'w-max max-w-xs',
      },
      padding: {
        default: 'p-4',
        none: 'p-0',
        compact: 'p-1',
        comfortable: 'p-2',
        hint: 'px-3 py-2',
      },
      size: {
        default: '',
        sm: 'text-xs',
      },
      clip: {
        true: 'overflow-hidden',
      },
    },
    defaultVariants: {
      width: 'default',
      padding: 'default',
      size: 'default',
    },
  },
)

export interface PopoverContentProps
  extends ComponentProps<typeof BasePopover.Popup>, VariantProps<typeof popoverContentVariants> {
  align?: 'start' | 'center' | 'end'
  side?: 'top' | 'right' | 'bottom' | 'left'
  sideOffset?: number
}

function PopoverContent({
  className,
  align = 'center',
  side,
  sideOffset = 4,
  children,
  width,
  padding,
  size,
  clip,
  ...props
}: PopoverContentProps) {
  return (
    <BasePopover.Portal>
      <BasePopover.Positioner side={side} sideOffset={sideOffset} align={align} className="z-(--z-modal)">
        <BasePopover.Popup
          data-slot="popover-content"
          className={cn(popoverContentVariants({ width, padding, size, clip }), className)}
          {...props}
        >
          {children}
        </BasePopover.Popup>
      </BasePopover.Positioner>
    </BasePopover.Portal>
  )
}

function PopoverClose({ ...props }: ComponentProps<typeof BasePopover.Close>) {
  return <BasePopover.Close data-slot="popover-close" {...props} />
}

export { Popover, PopoverClose, PopoverContent, PopoverTrigger }
