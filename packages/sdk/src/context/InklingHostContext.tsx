import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { ReactNode } from 'react'

import { createContext, use } from 'react'

export type InklingTranslateParams = Record<string, string | number | null | undefined>
export type InklingTranslate = (id: UiMessageId, params?: InklingTranslateParams) => string
export type InklingResolvedTheme = 'dark' | 'light'

export interface InklingHostValue {
  locale: AppLocale
  t: InklingTranslate
  resolvedTheme: InklingResolvedTheme
}

export interface InklingHostProviderProps {
  value: InklingHostValue
  children: ReactNode
}

const InklingHostContext = createContext<InklingHostValue | null>(null)

export function InklingHostProvider({ value, children }: InklingHostProviderProps) {
  return <InklingHostContext value={value}>{children}</InklingHostContext>
}

export function useInklingHost(): InklingHostValue {
  const value = use(InklingHostContext)
  if (value === null) {
    throw new Error(
      'useInklingHost() requires the inkling host context: mount <InklingHostProvider> above the editor and its cards.',
    )
  }
  return value
}

export function useInklingI18n(): Pick<InklingHostValue, 'locale' | 't'> {
  const { locale, t } = useInklingHost()
  return { locale, t }
}

export function useInklingTheme(): Pick<InklingHostValue, 'resolvedTheme'> {
  const { resolvedTheme } = useInklingHost()
  return { resolvedTheme }
}
