import type { ReactNode } from 'react'

import { MotionConfig } from 'motion/react'

import { BlogSettingsProvider } from '@/ui/design/lib/blog-settings-context'
import { useDocumentFacts } from '@/ui/design/lib/document-facts-context'
import { LocaleSyncProvider } from '@/ui/design/lib/LocaleSyncProvider'
import { defaultTransition } from '@/ui/design/lib/motion'
import { ThemeProvider } from '@/ui/design/lib/ThemeProvider'

export interface DocumentProvidersProps {
  children: ReactNode
}

export function DocumentProviders({ children }: DocumentProvidersProps) {
  const facts = useDocumentFacts()

  return (
    <ThemeProvider initialResolved={facts.theme ?? undefined}>
      <BlogSettingsProvider value={facts.settings}>
        <MotionConfig reducedMotion="user" transition={defaultTransition}>
          <LocaleSyncProvider locale={facts.locale} revision={facts.revision}>
            {children}
          </LocaleSyncProvider>
        </MotionConfig>
      </BlogSettingsProvider>
    </ThemeProvider>
  )
}
