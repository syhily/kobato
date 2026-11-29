import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { InklingHostValue, InklingResolvedTheme } from '@kobato/inkling/context/InklingHostContext'
import type { RenderHookOptions, RenderHookResult } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'

import { makeTranslator } from '@kobato/api/tests/utils/i18n'
import { InklingHostProvider } from '@kobato/inkling/context/InklingHostContext'
import { renderHook } from '@testing-library/react'

export function inklingHostValueFor(
  locale: AppLocale = 'zh-CN',
  resolvedTheme: InklingResolvedTheme = 'light',
): InklingHostValue {
  return { locale, t: makeTranslator(locale), resolvedTheme }
}

export interface InklingHostWrapOptions {
  locale?: AppLocale
  resolvedTheme?: InklingResolvedTheme
}

export function wrapWithInklingHost(node: ReactNode, options: InklingHostWrapOptions = {}): ReactElement {
  const value = inklingHostValueFor(options.locale ?? 'zh-CN', options.resolvedTheme ?? 'light')
  return <InklingHostProvider value={value}>{node}</InklingHostProvider>
}

export function renderHookWithInklingHost<Result, Props>(
  render: (initialProps: Props) => Result,
  options: InklingHostWrapOptions & Omit<RenderHookOptions<Props>, 'wrapper'> = {},
): RenderHookResult<Result, Props> {
  const { locale, resolvedTheme, ...renderOptions } = options
  const value = inklingHostValueFor(locale ?? 'zh-CN', resolvedTheme ?? 'light')
  return renderHook(render, {
    ...renderOptions,
    wrapper: ({ children }) => <InklingHostProvider value={value}>{children}</InklingHostProvider>,
  })
}
