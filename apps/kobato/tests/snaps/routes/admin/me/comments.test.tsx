import type { ReactNode } from 'react'
import type { RouteObject } from 'react-router'

import { uiMessagesZhCN } from '@kobato/api/floor/i18n/messages/ui/zh-CN'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { BlogSettingsProvider } from '@kobato/sdk/document/blog-settings-context'
import { DocumentFactsProvider } from '@kobato/sdk/document/document-facts-context'
import { I18nProvider } from '@kobato/sdk/document/I18nProvider'
import { ThemeProvider } from '@kobato/sdk/document/ThemeProvider'
import { asRoute } from '@kobato/test/route-test-utils'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { TEST_DOCUMENT_FACTS } from '@tests/utils/document-facts'
import { renderToStaticMarkup } from 'react-dom/server'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import MyCommentsRoute from '@/routes/admin/me/comments'

const CURRENT_USER = { id: '1', name: 'Alice', email: 'alice@example.com' }

const testQueryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
})

function renderWithOutlet(node: ReactNode, initialPath: string): string {
  const routes: RouteObject[] = [
    {
      path: '/',
      element: <Outlet context={{ currentUser: CURRENT_USER }} />,
      children: [{ path: '*', element: node }],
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

describe('snapshot: routes/admin/me/comments', () => {
  it('renders the my comments route with outlet context', () => {
    const Route = asRoute(MyCommentsRoute)
    const html = renderWithOutlet(
      <Route loaderData={{ status: 'all', q: '', entity: null, entityOptions: [] }} />,
      '/admin/me/comments',
    )
    expect(html).toContain('我的评论')
    expect(html).toContain('条评论')
  })
})
