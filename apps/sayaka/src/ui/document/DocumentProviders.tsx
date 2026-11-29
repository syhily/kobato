import type { ReactNode } from 'react'

import { LazyMotionConfig } from '@/ui/design/components/LazyMotion'
import { defaultTransition } from '@/ui/design/lib/motion'
import { BlogSettingsProvider } from '@/ui/document/blog-settings-context'
import { useDocumentFacts } from '@/ui/document/document-facts-context'
import { LocaleSyncProvider } from '@/ui/document/LocaleSyncProvider'
import { ThemeProvider } from '@/ui/document/ThemeProvider'

export interface DocumentProvidersProps {
  children: ReactNode
}

export function DocumentProviders({ children }: DocumentProvidersProps) {
  const facts = useDocumentFacts()

  return (
    <ThemeProvider initialResolved={facts.theme ?? undefined}>
      <BlogSettingsProvider value={facts.settings}>
        <LazyMotionConfig reducedMotion="user" transition={defaultTransition}>
          <LocaleSyncProvider locale={facts.locale} revision={facts.revision}>
            {children}
          </LocaleSyncProvider>
        </LazyMotionConfig>
      </BlogSettingsProvider>
    </ThemeProvider>
  )
}
