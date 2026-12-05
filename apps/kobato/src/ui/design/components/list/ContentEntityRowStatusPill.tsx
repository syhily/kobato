import type { ReactNode } from 'react'

type ContentEntityRowStatusPillTone = 'destructive' | 'draft' | 'warn'

const TONE_CLASSES: Record<ContentEntityRowStatusPillTone, { pill: string; dot: string }> = {
  destructive: {
    pill: 'inline-flex items-center gap-1.5 text-admin-sm font-medium text-destructive',
    dot: 'size-1.5 rounded-full bg-destructive',
  },
  draft: {
    pill: 'inline-flex items-center gap-1.5 text-admin-sm font-medium text-status-draft-fg',
    dot: 'size-1.5 rounded-full bg-status-draft-fg',
  },
  warn: {
    pill: 'inline-flex items-center gap-1.5 text-admin-sm font-medium text-status-warn-fg',
    dot: 'size-1.5 rounded-full bg-status-warn-fg',
  },
}

interface ContentEntityRowStatusPillProps {
  tone: ContentEntityRowStatusPillTone
  children: ReactNode
}

export function ContentEntityRowStatusPill({ tone, children }: ContentEntityRowStatusPillProps) {
  const classes = TONE_CLASSES[tone]
  return (
    <span className={classes.pill}>
      <span className={classes.dot} />
      {children}
    </span>
  )
}
