import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { BlogSettingsProvider } from '@kobato/sdk/document/blog-settings-context'
import { I18nProvider } from '@kobato/sdk/document/I18nProvider'
import { ThemeProvider } from '@kobato/sdk/document/ThemeProvider'
import { asRoute } from '@kobato/test/route-test-utils'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'

import { rootBootstrapQueryOptions } from '@/lib/root-bootstrap'
import MyCommentsRoute from '@/routes/admin/me/comments'

const CURRENT_USER = { id: '1', name: 'Alice', email: 'alice@example.com', role: 'admin' as const }

const testQueryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
})

function renderRoute(node: ReactNode) {
  const routes: RouteObject[] = [{ path: '*', element: node }]
  const router = createMemoryRouter(routes, { initialEntries: ['/admin/me/comments'] })
  return renderToStaticMarkup(
    <QueryClientProvider client={testQueryClient}>
      <ThemeProvider>
        <BlogSettingsProvider value={TEST_BLOG_SETTINGS_BUNDLE}>
          <I18nProvider locale="zh-CN" messages={uiMessagesZhCN}>
            <RouterProvider router={router} />
          </I18nProvider>
        </BlogSettingsProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
}
import type { ReactNode } from 'react'

import { uiMessagesFor } from '@kobato/api/floor/i18n/catalog'

const uiMessagesZhCN = uiMessagesFor('zh-CN')

describe('snapshot: routes/admin/me/comments', () => {
  beforeEach(() => {
    testQueryClient.clear()
    testQueryClient.setQueryData(orpcQuery.account.comments.searchMineEntities.queryOptions({ input: {} }).queryKey, {
      entities: [],
    })
    testQueryClient.setQueryData(rootBootstrapQueryOptions.queryKey, {
      admin: true,
      currentUser: CURRENT_USER,
      blogSettings: null,
      fonts: null,
      theme: null,
      csrfToken: 'csrf',
      rum: null,
      installState: 'installed',
      i18n: { locale: 'zh-CN', revision: 'r1', messages: uiMessagesZhCN },
    })
  })

  it('renders the my comments route from query cache', () => {
    const Route = asRoute(MyCommentsRoute)
    const html = renderRoute(<Route />)
    expect(html).toContain('我的评论')
    expect(html).toContain('条评论')
  })
})
