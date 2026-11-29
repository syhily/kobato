import type { InklingHostValue } from '@kobato/inkling/context/InklingHostContext'
import type { ReactNode } from 'react'

import { InklingHostProvider } from '@kobato/inkling/context/InklingHostContext'
import { useMemo } from 'react'

import { useI18n } from '@/ui/document/I18nProvider'
import { useTheme } from '@/ui/document/ThemeProvider'

export interface InklingHostBridgeProps {
  children: ReactNode
}

export function InklingHostBridge({ children }: InklingHostBridgeProps) {
  const { locale, t } = useI18n()
  const { resolvedTheme } = useTheme()
  const value = useMemo<InklingHostValue>(() => ({ locale, t, resolvedTheme }), [locale, t, resolvedTheme])
  return <InklingHostProvider value={value}>{children}</InklingHostProvider>
}
