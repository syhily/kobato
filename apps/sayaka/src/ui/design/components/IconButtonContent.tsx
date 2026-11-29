import type { ReactNode } from 'react'

import { cn } from '@/ui/design/lib/cn'

export interface IconButtonContentProps {
  children: ReactNode
  className?: string
}

export function IconButtonContent({ children, className }: IconButtonContentProps) {
  return <span className={cn('absolute top-0 flex size-full items-center justify-center', className)}>{children}</span>
}
