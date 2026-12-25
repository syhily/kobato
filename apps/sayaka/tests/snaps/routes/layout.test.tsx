import type { RouteObject } from 'react-router'

import { uiMessagesFor } from '@kobato/api/floor/i18n/catalog'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { BlogSettingsProvider } from '@kobato/sdk/document/blog-settings-context'
import { DocumentFactsProvider } from '@kobato/sdk/document/document-facts-context'
import { I18nProvider } from '@kobato/sdk/document/I18nProvider'
import { ThemeProvider } from '@kobato/sdk/document/ThemeProvider'
import { asRoute } from '@kobato/test/route-test-utils'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { TEST_DOCUMENT_FACTS } from '@tests/utils/document-facts'
import { renderToStaticMarkup } from 'react-dom/server'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import PublicLayoutRoute, { ErrorBoundary } from '@/routes/layout'

const uiMessagesZhCN = uiMessagesFor('zh-CN')

const testQueryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
})

function renderRoutes(routes: RouteObject[], initialPath: string): string {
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

describe('snapshot: routes/public/layout', () => {
  it('renders the public layout around an outlet child', () => {
    const Layout = asRoute(PublicLayoutRoute)
    const html = renderRoutes(
      [
        {
          path: '/',
          element: <Layout loaderData={{}} />,
          children: [{ index: true, element: <span>child content</span> }],
        },
      ],
      '/',
    )
    expect(html).toContain('且听书吟')
    expect(html).toContain('child content')
  })

  it('renders the error boundary inside the chrome', () => {
    const Boundary = asRoute(ErrorBoundary)
    const notFound = { status: 404, statusText: 'Not Found', internal: false, data: null }
    const html = renderRoutes(
      [
        {
          path: '/',
          element: <Boundary error={notFound} />,
        },
      ],
      '/',
    )
    expect(html).toContain('404')
    expect(html).toContain('抱歉，没有你要找的内容')
    expect(html).toContain('且听书吟')
  })
})
