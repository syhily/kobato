import type { ComponentProps } from 'react'

import { useRender } from '@base-ui/react/use-render'
import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'

const buttonVariants = cva(
  'relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-interactive-bg outline-none focus-visible:border-ring focus-visible:shadow-focus disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive data-[empty=true]:text-muted-foreground [&_[data-icon=lg]:not([class*=size-])]:size-5 [&_[data-icon=sm]:not([class*=size-])]:size-3 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary/90',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-accent',
        outline: 'border border-input bg-background hover:bg-accent hover:text-accent-foreground',
        ghost: 'hover:bg-accent hover:text-accent-foreground',
        quiet: 'text-muted-foreground hover:bg-accent hover:text-foreground',
        link: 'text-primary underline-offset-4 hover:underline',
        'link-destructive': 'text-destructive underline-offset-4 hover:underline',
        destructive: 'bg-destructive text-white hover:bg-destructive/90',
        'destructive-soft': 'bg-destructive/10 text-destructive hover:bg-destructive hover:text-white',
        'destructive-ghost': 'text-muted-foreground hover:bg-destructive/10 hover:text-destructive',
        'destructive-row': 'text-destructive group-hover/delete:text-white hover:bg-transparent hover:text-white',
      },
      size: {
        xs: 'h-7 gap-1.5 rounded-md px-2.5 text-xs',
        sm: 'h-9 gap-1.5 px-3.5',
        default: 'h-10 px-5 py-2.5',
        lg: 'h-11 px-7 py-2.5',
        'icon-xs': 'size-7',
        'icon-sm': 'size-8',
        icon: 'size-9',
        'icon-lg': 'size-11',
      },
      shape: {
        default: '',
        circle: 'rounded-full',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
      shape: 'default',
    },
  },
)

export interface ButtonProps extends ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  render?: useRender.RenderProp
}

function Button({ className, variant, size, shape, render, ...props }: ButtonProps) {
  return useRender({
    defaultTagName: 'button',
    render,
    props: {
      type: 'button',
      'data-slot': 'button',
      ...props,
      className: cn(buttonVariants({ variant, size, shape }), className),
    },
  })
}

export { Button, buttonVariants }
