import type { InklingHostValue } from '@kobato/inkling/context/InklingHostContext'
import type { ReactNode } from 'react'

import { InklingHostProvider } from '@kobato/inkling/context/InklingHostContext'
import { useI18n } from '@kobato/ui/lib/I18nProvider'
import { useTheme } from '@kobato/ui/lib/ThemeProvider'
import { useMemo } from 'react'

export interface InklingHostBridgeProps {
  children: ReactNode
}

export function InklingHostBridge({ children }: InklingHostBridgeProps) {
  const { locale, t } = useI18n()
  const { resolvedTheme } = useTheme()
  const value = useMemo<InklingHostValue>(() => ({ locale, t, resolvedTheme }), [locale, t, resolvedTheme])
  return <InklingHostProvider value={value}>{children}</InklingHostProvider>
}
