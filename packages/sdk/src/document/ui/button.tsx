import type { ComponentProps } from 'react'

import { useRender } from '@base-ui/react/use-render'
import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'

const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:border-ring focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive [&_[data-icon=lg]]:size-5 [&_[data-icon=sm]]:size-3 [&_[data-icon]]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4',
  {
    variants: {
      size: {
        default: 'h-10 px-5 py-2.5',
        xs: 'h-7 gap-1.5 px-2.5 text-xs',
        'xs-tight': 'h-7 gap-1.5 px-2 text-xs',
        sm: 'h-9 gap-1.5 rounded-md px-3.5 py-2',
        compact: 'h-8 px-3 text-xs',
        lg: 'h-11 rounded-md px-7 py-2.5',
        'lg-wide': 'h-11 rounded-md px-10 py-2.5',
        icon: 'relative size-9',
        iconSm: 'relative size-8',
        iconMd: 'relative size-btn-icon-md',
        iconLg: 'relative size-11',
      },
      variant: {
        default: 'bg-btn-primary-bg text-primary-foreground hover:bg-btn-hover-bg hover:text-btn-hover-fg',
        destructive:
          'bg-destructive text-destructive-foreground hover:bg-btn-destructive-hover-bg hover:text-btn-destructive-hover-fg',
        'destructive-soft': 'bg-destructive/10 text-destructive hover:bg-destructive hover:text-destructive-foreground',
        'destructive-strong': 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
        'destructive-ghost': 'text-destructive hover:bg-destructive/10 hover:text-destructive',
        'destructive-row': 'text-destructive group-hover/delete:text-white hover:bg-transparent hover:text-white',
        outline: 'border border-line-muted bg-background hover:bg-ga-100 hover:text-accent-foreground',
        'outline-strong': 'border border-ink-4 bg-background hover:bg-ga-100 hover:text-accent-foreground',
        'outline-clear': 'border border-line-muted bg-transparent hover:bg-ga-100 hover:text-accent-foreground',
        'outline-active': 'border border-foreground/30 bg-secondary hover:bg-ga-100 hover:text-accent-foreground',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-ga-100',
        'secondary-quiet': 'bg-secondary text-muted-foreground hover:bg-secondary hover:text-foreground',
        ghost: 'hover:bg-ga-100 hover:text-accent-foreground',
        quiet: 'text-muted-foreground hover:bg-ga-100 hover:text-foreground',
        'quiet-danger': 'text-muted-foreground hover:bg-destructive/10 hover:text-destructive',
        link: 'text-primary underline-offset-4 hover:underline',
        'link-danger': 'text-destructive underline-offset-4 hover:underline',
        light: 'border border-btn-light-border bg-btn-light-bg text-btn-light-fg hover:text-btn-light-hover-fg',
        dark: 'border border-brand-dark bg-brand-dark text-ink-on-dark hover:border-brand-darker hover:bg-brand-darker hover:text-white',
        fab: 'bg-fab-bg text-fab-fg shadow-tooltip hover:bg-fab-bg hover:text-fab-fg',
        'neutral-brand': 'text-foreground hover:text-primary focus-visible:text-primary',
        like: 'border border-like-bg bg-like-bg text-ink-on-dark transition-like duration-200 ease-pop hover:scale-104 hover:border-like-bg-hover hover:bg-like-bg-hover hover:text-white hover:shadow-like-hover data-[liked=true]:border-like-active data-[liked=true]:bg-like-active data-[liked=true]:text-white data-[liked=true]:shadow-like-active',
        brand: 'h-auth-btn rounded-xl bg-brand text-xl font-normal text-white hover:opacity-90',
        field:
          'h-9 w-full justify-start gap-2 border border-line-muted bg-transparent px-3 py-2 font-normal shadow-xs transition-interactive hover:bg-ga-100 hover:text-accent-foreground data-popup-open:border-ring data-popup-open:shadow-focus',
      },
      shape: {
        default: '',
        circle: 'rounded-full',
        pill: 'rounded-pill',
      },
      block: {
        true: 'block w-full',
        false: '',
      },
      width: {
        full: 'w-full',
        adaptive: 'w-full sm:w-auto',
      },
      align: {
        start: 'justify-start text-left',
      },
      weight: {
        normal: 'font-normal',
      },
      mutedWhenEmpty: {
        true: 'data-[empty=true]:text-muted-foreground',
      },
      elevated: {
        true: 'shadow-lg',
      },
      framed: {
        true: 'border border-transparent',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

export interface ButtonProps extends ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  render?: useRender.RenderProp
}

function Button({
  className,
  variant,
  size,
  shape,
  block,
  width,
  align,
  weight,
  mutedWhenEmpty,
  elevated,
  framed,
  render,
  ...props
}: ButtonProps) {
  const element = useRender({
    defaultTagName: 'button',
    render,
    props: {
      type: 'button',
      'data-slot': 'button',
      ...props,
      className: cn(
        buttonVariants({
          variant,
          size,
          shape,
          block,
          width,
          align,
          weight,
          mutedWhenEmpty,
          elevated,
          framed,
          className,
        }),
      ),
    },
  })
  return element
}

export { Button, buttonVariants }
