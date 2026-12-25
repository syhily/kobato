import type { ComponentProps } from 'react'

import { cn } from '@kobato/sdk/document/cn'
import { SelectTrigger } from '@kobato/sdk/document/ui/select'

function AuthSelectTrigger({ className, ...props }: ComponentProps<typeof SelectTrigger>) {
  return (
    <SelectTrigger
      className={cn(
        'h-13.5 w-full rounded-xl border-0 bg-muted/50 px-4 text-xl focus-visible:bg-background focus-visible:ring-2 focus-visible:ring-primary/25',
        className,
      )}
      {...props}
    />
  )
}

export { AuthSelectTrigger }
