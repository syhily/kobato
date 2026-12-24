import type { ReactNode } from 'react'

import { useMemo } from 'react'

import type { InklingHostValue } from '../context/InklingHostContext'

import { InklingHostProvider } from '../context/InklingHostContext'
import { useI18n } from './I18nProvider'
import { useTheme } from './ThemeProvider'

export interface InklingHostBridgeProps {
  children: ReactNode
}

export function InklingHostBridge({ children }: InklingHostBridgeProps) {
  const { locale, t } = useI18n()
  const { resolvedTheme } = useTheme()
  const value = useMemo<InklingHostValue>(() => ({ locale, t, resolvedTheme }), [locale, t, resolvedTheme])
  return <InklingHostProvider value={value}>{children}</InklingHostProvider>
}
