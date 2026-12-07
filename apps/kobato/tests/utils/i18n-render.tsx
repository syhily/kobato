import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { UiMessages } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { ReactElement, ReactNode } from 'react'

import { uiMessagesEnUS } from '@kobato/api/floor/i18n/messages/ui/en-US'
import { uiMessagesZhCN } from '@kobato/api/floor/i18n/messages/ui/zh-CN'
import { uiMessagesZhHK } from '@kobato/api/floor/i18n/messages/ui/zh-HK'
import { uiMessagesZhTW } from '@kobato/api/floor/i18n/messages/ui/zh-TW'
import { I18nProvider } from '@kobato/sdk/document/I18nProvider'
import { QueryClientProvider } from '@tanstack/react-query'
import { render, renderHook, type RenderHookOptions, type RenderHookResult } from '@testing-library/react'
import { testQueryClient } from '@tests/utils/render'
const CATALOGS = {
  'en-US': uiMessagesEnUS,
  'zh-CN': uiMessagesZhCN,
  'zh-HK': uiMessagesZhHK,
  'zh-TW': uiMessagesZhTW,
} as const satisfies Record<AppLocale, UiMessages>

export interface I18nTestOptions {
  locale?: AppLocale
  messages?: UiMessages
}

export function wrapWithI18n(node: ReactNode, options: I18nTestOptions = {}): ReactElement {
  const locale = options.locale ?? 'zh-CN'
  return (
    <I18nProvider locale={locale} messages={options.messages ?? CATALOGS[locale]}>
      {node}
    </I18nProvider>
  )
}

export function renderWithI18n(ui: ReactElement, options: I18nTestOptions = {}) {
  return render(wrapWithI18n(ui, options))
}

export interface RenderHookWithI18nOptions<Props> extends Omit<RenderHookOptions<Props>, 'wrapper'> {
  locale?: AppLocale
}

export function renderHookWithI18n<Result, Props>(
  callback: (initialProps: Props) => Result,
  options: RenderHookWithI18nOptions<Props> = {},
): RenderHookResult<Result, Props> {
  const { locale, ...rest } = options
  return renderHook(callback, {
    ...rest,
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={testQueryClient}>{wrapWithI18n(children, { locale })}</QueryClientProvider>
    ),
  })
}
