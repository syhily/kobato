import type { ComponentProps } from 'react'

import { Tabs as BaseTabs } from '@base-ui/react/tabs'
import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'

const tabsVariants = cva('flex flex-col', {
  variants: {
    gap: {
      default: 'gap-2',
      none: 'gap-0',
    },
    fill: {
      true: 'min-h-0 flex-1',
    },
  },
  defaultVariants: {
    gap: 'default',
  },
})

export interface TabsProps
  extends Omit<ComponentProps<typeof BaseTabs.Root>, 'value'>, VariantProps<typeof tabsVariants> {
  value?: string
}

function Tabs({ className, value, gap, fill, ...props }: TabsProps) {
  return (
    <BaseTabs.Root data-slot="tabs" value={value} className={cn(tabsVariants({ gap, fill }), className)} {...props} />
  )
}

const tabsListVariants = cva(
  'inline-flex w-fit items-center justify-center gap-1 rounded-lg border bg-muted/60 p-0.75 text-muted-foreground',
  {
    variants: {
      size: {
        default: 'h-9',
        sm: 'h-8',
        xs: 'h-7 shrink-0 text-xs',
      },
      full: {
        true: 'w-full',
      },
      fitContent: {
        true: 'min-w-max',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  },
)

export interface TabsListProps extends ComponentProps<typeof BaseTabs.List>, VariantProps<typeof tabsListVariants> {}

function TabsList({ className, size, full, fitContent, ...props }: TabsListProps) {
  return (
    <BaseTabs.List
      data-slot="tabs-list"
      className={cn(tabsListVariants({ size, full, fitContent }), className)}
      {...props}
    />
  )
}

const tabsTriggerVariants = cva(
  'inline-flex h-tab-fill flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-3 py-1 text-sm font-medium whitespace-nowrap text-muted-foreground transition-interactive-bg hover:text-foreground focus-visible:border-ring focus-visible:shadow-focus focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 data-active:border-border data-active:bg-background data-active:text-foreground data-active:shadow-sm [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4',
  {
    variants: {
      size: {
        default: '',
        sm: 'px-3 py-1 text-xs',
        xs: 'px-2 py-0.5 text-xs',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  },
)

export interface TabsTriggerProps
  extends Omit<ComponentProps<typeof BaseTabs.Tab>, 'value'>, VariantProps<typeof tabsTriggerVariants> {
  value?: string
}

function TabsTrigger({ className, value, size, ...props }: TabsTriggerProps) {
  return (
    <BaseTabs.Tab
      data-slot="tabs-trigger"
      value={value}
      className={cn(tabsTriggerVariants({ size }), className)}
      {...props}
    />
  )
}

const tabsContentVariants = cva('flex-1 outline-none', {
  variants: {
    spacing: {
      default: '',
      sm: 'mt-3',
    },
    layout: {
      default: '',
      column: 'flex min-h-0 flex-col',
    },
  },
  defaultVariants: {
    spacing: 'default',
    layout: 'default',
  },
})

export interface TabsContentProps
  extends Omit<ComponentProps<typeof BaseTabs.Panel>, 'value'>, VariantProps<typeof tabsContentVariants> {
  value?: string
}

function TabsContent({ className, value, spacing, layout, ...props }: TabsContentProps) {
  return (
    <BaseTabs.Panel
      data-slot="tabs-content"
      value={value}
      className={cn(tabsContentVariants({ spacing, layout }), className)}
      {...props}
    />
  )
}

export { Tabs, TabsContent, TabsList, TabsTrigger }
