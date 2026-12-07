import type { ReactNode } from 'react'

import { BlogSettingsProvider } from '@kobato/sdk/document/blog-settings-context'
import { useDocumentFacts } from '@kobato/sdk/document/document-facts-context'
import { LocaleSyncProvider } from '@kobato/sdk/document/LocaleSyncProvider'
import { defaultTransition } from '@kobato/sdk/document/motion'
import { ThemeProvider } from '@kobato/sdk/document/ThemeProvider'
import { MotionConfig } from 'motion/react'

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
