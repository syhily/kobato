import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'
import { Button, type ButtonProps } from '@kobato/sdk/document/ui/button'

const publicButtonVariants = cva('', {
  variants: {
    tone: {
      dark: 'border-brand-dark bg-brand-dark text-ink-on-dark hover:border-brand-darker hover:bg-brand-darker hover:text-white',
      surface:
        'border-surface-soft bg-surface-soft text-muted-foreground hover:bg-surface-soft hover:text-foreground dark:border-border dark:bg-border-strong dark:hover:bg-border-strong dark:hover:text-primary',
      floating:
        'border-0 bg-canvas shadow-tooltip hover:bg-canvas hover:text-foreground dark:bg-surface-dim dark:hover:bg-surface-dim',
    },
  },
  defaultVariants: {
    tone: 'surface',
  },
})

interface PublicButtonProps
  extends Omit<ButtonProps, 'variant' | 'size' | 'shape'>, VariantProps<typeof publicButtonVariants> {
  size?: ButtonProps['size']
  shape?: ButtonProps['shape']
}

export function PublicButton({ tone = 'surface', className, size, shape, ...props }: PublicButtonProps) {
  const resolvedSize = size ?? (tone === 'floating' ? 'icon-lg' : 'default')
  const resolvedShape = shape ?? (tone === 'floating' ? 'circle' : 'default')
  return (
    <Button
      variant="outline"
      size={resolvedSize}
      shape={resolvedShape}
      className={cn(publicButtonVariants({ tone }), className)}
      {...props}
    />
  )
}
