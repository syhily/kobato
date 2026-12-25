import type { ComponentProps } from 'react'

import { Tabs as BaseTabs } from '@base-ui/react/tabs'
import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'

type TabsProps = Omit<ComponentProps<typeof BaseTabs.Root>, 'value'> & {
  value?: string
}

function Tabs({ className, value, ...props }: TabsProps) {
  return <BaseTabs.Root data-slot="tabs" value={value} className={cn('flex flex-col gap-2', className)} {...props} />
}

function TabsList({ className, ...props }: ComponentProps<typeof BaseTabs.List>) {
  return (
    <BaseTabs.List
      data-slot="tabs-list"
      className={cn(
        'inline-flex h-9 w-fit items-center justify-center gap-1 rounded-lg border bg-muted/60 p-0.75 text-muted-foreground',
        className,
      )}
      {...props}
    />
  )
}

const tabsTriggerVariants = cva(
  'inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-3 py-1 text-sm font-medium whitespace-nowrap text-muted-foreground transition-interactive-bg hover:text-foreground focus-visible:border-ring focus-visible:shadow-focus focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 data-active:border-border data-active:bg-background data-active:text-foreground data-active:shadow-sm [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4',
  {
    variants: {
      size: {
        default: 'text-sm',
        sm: 'text-xs',
        xs: 'px-2 py-0.5 text-xs',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  },
)

type TabsTriggerProps = Omit<ComponentProps<typeof BaseTabs.Tab>, 'value'> &
  VariantProps<typeof tabsTriggerVariants> & {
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

interface TabsContentProps extends Omit<ComponentProps<typeof BaseTabs.Panel>, 'value'> {
  value?: string
}

function TabsContent({ className, value, ...props }: TabsContentProps) {
  return (
    <BaseTabs.Panel
      data-slot="tabs-content"
      value={value}
      className={cn('flex-1 outline-none', className)}
      {...props}
    />
  )
}

export { Tabs, TabsContent, TabsList, TabsTrigger }
