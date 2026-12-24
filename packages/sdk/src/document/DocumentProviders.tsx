import type { ReactNode } from 'react'

import { MotionConfig } from 'motion/react'

import { BlogSettingsProvider } from './blog-settings-context'
import { useDocumentFacts } from './document-facts-context'
import { LocaleSyncProvider } from './LocaleSyncProvider'
import { defaultTransition } from './motion'
import { ThemeProvider } from './ThemeProvider'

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
