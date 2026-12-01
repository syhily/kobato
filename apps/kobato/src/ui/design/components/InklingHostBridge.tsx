import type { InklingHostValue } from '@kobato/sdk/context/InklingHostContext'
import type { ReactNode } from 'react'

import { InklingHostProvider } from '@kobato/sdk/context/InklingHostContext'
import { useMemo } from 'react'

import { useI18n } from '@/ui/design/lib/I18nProvider'
import { useTheme } from '@/ui/design/lib/ThemeProvider'

export interface InklingHostBridgeProps {
  children: ReactNode
}

export function InklingHostBridge({ children }: InklingHostBridgeProps) {
  const { locale, t } = useI18n()
  const { resolvedTheme } = useTheme()
  const value = useMemo<InklingHostValue>(() => ({ locale, t, resolvedTheme }), [locale, t, resolvedTheme])
  return <InklingHostProvider value={value}>{children}</InklingHostProvider>
}
