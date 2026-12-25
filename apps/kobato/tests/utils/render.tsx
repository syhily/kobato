import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { ReactElement, ReactNode } from 'react'

import { uiMessagesFor } from '@kobato/api/floor/i18n/catalog'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { BlogSettingsProvider } from '@kobato/sdk/document/blog-settings-context'
import { DocumentFactsProvider } from '@kobato/sdk/document/document-facts-context'
import { I18nProvider } from '@kobato/sdk/document/I18nProvider'
import { ThemeProvider } from '@kobato/sdk/document/ThemeProvider'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { TEST_DOCUMENT_FACTS } from '@tests/utils/document-facts'
import { Buffer } from 'node:buffer'
import { renderToStaticMarkup, renderToString } from 'react-dom/server'
import { prerenderToNodeStream } from 'react-dom/static'
import { createMemoryRouter, Outlet, type RouteObject, RouterProvider } from 'react-router'
import { beforeEach } from 'vitest'

const uiMessagesZhCN = uiMessagesFor('zh-CN')

export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  })
}

let currentClient = createTestQueryClient()

beforeEach(() => {
  currentClient = createTestQueryClient()
})

export const testQueryClient: QueryClient = new Proxy(createTestQueryClient(), {
  get(_target, prop): unknown {
    const value: unknown = Reflect.get(currentClient, prop, currentClient)
    if (typeof value === 'function') {
      return (...args: unknown[]): unknown => Reflect.apply(value, currentClient, args)
    }
    return value
  },
})

export function renderToHtml(element: ReactElement, options: { settings?: BlogSettingsBundle } = {}): string {
  return renderToString(
    <QueryClientProvider client={testQueryClient}>
      <ThemeProvider>
        <BlogSettingsProvider value={options.settings ?? TEST_BLOG_SETTINGS_BUNDLE}>
          <DocumentFactsProvider value={TEST_DOCUMENT_FACTS}>
            <I18nProvider locale="zh-CN" messages={uiMessagesZhCN}>
              {element}
            </I18nProvider>
          </DocumentFactsProvider>
        </BlogSettingsProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
}

export function renderInRouter(
  node: ReactNode,
  initialPath: string = '/',
  options: { locale?: AppLocale } = {},
): string {
  const locale = options.locale ?? 'zh-CN'
  const routes: RouteObject[] = [{ path: '*', element: <>{node}</> }]
  const router = createMemoryRouter(routes, { initialEntries: [initialPath] })
  return renderToStaticMarkup(
    <QueryClientProvider client={testQueryClient}>
      <ThemeProvider>
        <BlogSettingsProvider value={TEST_BLOG_SETTINGS_BUNDLE}>
          <DocumentFactsProvider value={TEST_DOCUMENT_FACTS}>
            <I18nProvider locale={locale} messages={locale === 'zh-CN' ? uiMessagesZhCN : uiMessagesFor(locale)}>
              <RouterProvider router={router} />
            </I18nProvider>
          </DocumentFactsProvider>
        </BlogSettingsProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
}

export function renderInRouterWithOutlet(node: ReactNode, initialPath: string, outletContext: unknown): string {
  const routes: RouteObject[] = [
    {
      path: '/',
      element: <Outlet context={outletContext} />,
      children: [{ path: '*', element: <>{node}</> }],
    },
  ]
  const router = createMemoryRouter(routes, { initialEntries: [initialPath] })
  return renderToStaticMarkup(
    <QueryClientProvider client={testQueryClient}>
      <ThemeProvider>
        <BlogSettingsProvider value={TEST_BLOG_SETTINGS_BUNDLE}>
          <DocumentFactsProvider value={TEST_DOCUMENT_FACTS}>
            <I18nProvider locale="zh-CN" messages={uiMessagesZhCN}>
              <RouterProvider router={router} />
            </I18nProvider>
          </DocumentFactsProvider>
        </BlogSettingsProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
}

export async function prerenderToHtml(element: ReactNode): Promise<string> {
  const { prelude } = await prerenderToNodeStream(
    <QueryClientProvider client={testQueryClient}>
      <ThemeProvider>
        <BlogSettingsProvider value={TEST_BLOG_SETTINGS_BUNDLE}>
          <DocumentFactsProvider value={TEST_DOCUMENT_FACTS}>
            <I18nProvider locale="zh-CN" messages={uiMessagesZhCN}>
              {element}
            </I18nProvider>
          </DocumentFactsProvider>
        </BlogSettingsProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
  const chunks: Buffer[] = []
  for await (const chunk of prelude) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export async function prerenderInRouter(node: ReactNode, initialPath: string = '/'): Promise<string> {
  const routes: RouteObject[] = [{ path: '*', element: <>{node}</> }]
  const router = createMemoryRouter(routes, { initialEntries: [initialPath] })
  const { prelude } = await prerenderToNodeStream(
    <QueryClientProvider client={testQueryClient}>
      <ThemeProvider>
        <BlogSettingsProvider value={TEST_BLOG_SETTINGS_BUNDLE}>
          <DocumentFactsProvider value={TEST_DOCUMENT_FACTS}>
            <I18nProvider locale="zh-CN" messages={uiMessagesZhCN}>
              <RouterProvider router={router} />
            </I18nProvider>
          </DocumentFactsProvider>
        </BlogSettingsProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
  const chunks: Buffer[] = []
  for await (const chunk of prelude) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export function stableHtml(html: string): string {
  return html
    .replace(/\s+data-react[\w-]+="[^"]*"/g, '')
    .replace(/<!--\$-->|<!--\/\$-->|<!--\$\?-->|<!--\$!-->|<!---->/g, '')
    .replace(/id="base-ui-[^"]*"/g, 'id="base-ui-id"')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export function parseFragment(html: string): ParentNode {
  const template = document.createElement('template')
  template.innerHTML = html
  return template.content
}
