import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip'
import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'
import {
  type ComponentProps,
  type ReactNode,
  type ButtonHTMLAttributes,
  type JSX,
  type ElementType,
  createContext,
  use,
} from 'react'
export type TooltipPlacement = 'top' | 'left'

const PUBLIC_BASE_CLASS =
  'pointer-events-none relative w-max max-w-tooltip rounded-xs bg-canvas px-2.5 py-1.5 text-admin-sm leading-tooltip text-ink-1 shadow-tooltip'

const ARROW_CLASS =
  'before:absolute before:size-0 before:border-solid' +
  ' data-[side=top]:before:left-1/2 data-[side=top]:before:-bottom-1.5 data-[side=top]:before:-ml-1.5' +
  ' data-[side=top]:before:border-x-[6px] data-[side=top]:before:border-t-[6px] data-[side=top]:before:border-b-0' +
  ' data-[side=top]:before:border-x-transparent data-[side=top]:before:border-t-(--canvas)' +
  ' data-[side=bottom]:before:left-1/2 data-[side=bottom]:before:-top-1.5 data-[side=bottom]:before:-ml-1.5' +
  ' data-[side=bottom]:before:border-x-[6px] data-[side=bottom]:before:border-b-[6px] data-[side=bottom]:before:border-t-0' +
  ' data-[side=bottom]:before:border-x-transparent data-[side=bottom]:before:border-b-(--canvas)' +
  ' data-[side=left]:before:top-1/2 data-[side=left]:before:-right-1.5 data-[side=left]:before:-mt-1.5' +
  ' data-[side=left]:before:border-y-[6px] data-[side=left]:before:border-l-[6px] data-[side=left]:before:border-r-0' +
  ' data-[side=left]:before:border-y-transparent data-[side=left]:before:border-l-(--canvas)' +
  ' data-[side=right]:before:top-1/2 data-[side=right]:before:-left-1.5 data-[side=right]:before:-mt-1.5' +
  ' data-[side=right]:before:border-y-[6px] data-[side=right]:before:border-r-[6px] data-[side=right]:before:border-l-0' +
  ' data-[side=right]:before:border-y-transparent data-[side=right]:before:border-r-(--canvas)'

const PlacementContext = createContext<TooltipPlacement>('top')

function TooltipProvider({ delay = 150, ...props }: ComponentProps<typeof BaseTooltip.Provider>) {
  return <BaseTooltip.Provider data-slot="tooltip-provider" delay={delay} {...props} />
}

export interface TooltipRootProps {
  children: ReactNode
  placement?: TooltipPlacement
}

function TooltipRoot({ children, placement = 'top' }: TooltipRootProps) {
  return (
    <TooltipProvider delay={150}>
      <BaseTooltip.Root>
        <PlacementContext value={placement}>{children}</PlacementContext>
      </BaseTooltip.Root>
    </TooltipProvider>
  )
}

const tooltipTriggerVariants = cva('', {
  variants: {
    variant: {
      hint: 'cursor-help truncate text-left text-admin-sm text-muted-foreground hover:text-foreground focus-visible:rounded-sm focus-visible:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
      icon: 'inline-flex cursor-help text-muted-foreground transition-colors hover:text-foreground',
      'widget-title':
        'relative border-t-2 border-widget-border px-0 py-5 text-base text-brand before:absolute before:-top-0.5 before:left-0 before:h-0.5 before:w-8 before:bg-brand before:content-empty',
    },
  },
})

export interface TooltipTriggerProps extends ButtonHTMLAttributes<HTMLElement> {
  as?: keyof JSX.IntrinsicElements
  children: ReactNode
  closeOnClick?: boolean
  variant?: VariantProps<typeof tooltipTriggerVariants>['variant']
}

function TooltipTrigger({
  as = 'button',
  type = 'button',
  children,
  closeOnClick,
  variant,
  className,
  ...rest
}: TooltipTriggerProps) {
  const Comp = as as ElementType
  return (
    <BaseTooltip.Trigger
      closeOnClick={closeOnClick}
      render={
        <Comp
          type={as === 'button' ? type : undefined}
          className={cn(tooltipTriggerVariants({ variant }), className)}
          {...rest}
        >
          {children}
        </Comp>
      }
    />
  )
}

export interface TooltipContentProps {
  children: ReactNode
}

function TooltipContent({ children }: TooltipContentProps) {
  const placement = use(PlacementContext)
  if (children === null || children === undefined || children === false || children === '') {
    return null
  }
  return (
    <BaseTooltip.Portal>
      <BaseTooltip.Positioner className="z-(--z-tooltip)" side={placement} sideOffset={8}>
        <BaseTooltip.Popup className={cn(PUBLIC_BASE_CLASS, ARROW_CLASS)}>{children}</BaseTooltip.Popup>
      </BaseTooltip.Positioner>
    </BaseTooltip.Portal>
  )
}

export const Tooltip = Object.assign(TooltipRoot, {
  Root: TooltipRoot,
  Trigger: TooltipTrigger,
  Content: TooltipContent,
})

export { TooltipProvider }
