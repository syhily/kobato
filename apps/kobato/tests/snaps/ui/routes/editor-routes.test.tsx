import { uiMessagesZhCN } from '@kobato/api/floor/i18n/messages/ui/zh-CN'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { I18nProvider } from '@kobato/sdk/document/I18nProvider'
import { asRoute } from '@kobato/test/route-test-utils'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderInRouter, stableHtml } from '@tests/utils/render'
import { renderToStaticMarkup } from 'react-dom/server'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import { describe, expect, it } from 'vitest'

import { rootBootstrapQueryOptions } from '@/lib/root-bootstrap'
import EditorLayoutRouteRaw from '@/routes/editor/layout'
import PageEditRouteRaw from '@/routes/editor/page/edit'
import PageNewRouteRaw from '@/routes/editor/page/new'
import PostAnalyticsRouteRaw from '@/routes/editor/post/analytics'
import PostEditRouteRaw from '@/routes/editor/post/edit'
import PostNewRouteRaw from '@/routes/editor/post/new'

const EditorLayoutRoute = asRoute(EditorLayoutRouteRaw)
const PageEditRoute = asRoute(PageEditRouteRaw)
const PageNewRoute = asRoute(PageNewRouteRaw)
const PostAnalyticsRoute = asRoute(PostAnalyticsRouteRaw)
const PostEditRoute = asRoute(PostEditRouteRaw)
const PostNewRoute = asRoute(PostNewRouteRaw)

const CURRENT_USER = { id: '1', name: 'Alice', email: 'alice@example.com' }

const testQueryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
})

describe('editor routes — Component SSR renders', () => {
  it('editor/layout renders its outlet children through RouteRoleBoundary for an author in query cache', () => {
    testQueryClient.setQueryData(rootBootstrapQueryOptions.queryKey, {
      admin: false,
      currentUser: { ...CURRENT_USER, role: 'author' },
      blogSettings: null,
      fonts: null,
      theme: null,
      csrfToken: 'csrf',
      rum: null,
      installState: 'installed',
      i18n: { locale: 'zh-CN', revision: 'r1', messages: uiMessagesZhCN },
    })
    const routes: RouteObject[] = [
      {
        path: '/editor',
        element: <EditorLayoutRoute />,
        children: [{ path: 'post/new', element: <div>editor-child</div> }],
      },
    ]
    const router = createMemoryRouter(routes, { initialEntries: ['/editor/post/new'] })
    void router.initialize()
    const html = renderToStaticMarkup(
      <QueryClientProvider client={testQueryClient}>
        <I18nProvider locale="zh-CN" messages={uiMessagesZhCN}>
          <RouterProvider router={router} />
        </I18nProvider>
      </QueryClientProvider>,
    )
    expect(html).toContain('editor-child')
  })

  it('editor/post/analytics renders the post analytics chrome with title and back link', () => {
    const html = stableHtml(
      renderInRouter(
        <PostAnalyticsRoute
          loaderData={{
            post: { id: '7', title: 'Editor Post', slug: 'editor-post' },
            counters: unsafeCast<Record<string, unknown>>({}),
            initialMetrics: {},
          }}
        />,
        '/editor/post/7/analytics',
      ),
    )
    expect(html).toContain('文章分析')
    expect(html).toContain('Editor Post')
    expect(html).toContain('返回编辑器')
  })

  it('editor/post/edit mounts the PostEditorRoute loader (detail query pending → skeleton)', () => {
    const html = stableHtml(renderInRouter(<PostEditRoute loaderData={null} params={{ id: '7' }} />, '/editor/post/7'))
    expect(html).toContain('min-h-admin-content-min')
    expect(html).not.toContain('无法打开文章编辑器')
  })

  it('editor/post/new renders the PostEditorShell (create mode) wrapper', () => {
    const html = stableHtml(renderInRouter(<PostNewRoute loaderData={null} />, '/editor/post/new'))
    expect(html).toContain('placeholder="文章标题"')
    expect(html).toContain('aria-label="URL slug"')
    expect(html).toContain('点击「创建文章」后才会同步到服务器')
    expect(html).toContain('返回列表')
  })

  it('editor/page/edit mounts the PageEditorRoute loader (detail query pending → skeleton)', () => {
    const html = stableHtml(renderInRouter(<PageEditRoute loaderData={null} params={{ id: '3' }} />, '/editor/page/3'))
    expect(html).toContain('min-h-admin-content-min')
    expect(html).not.toContain('无法打开页面编辑器')
  })

  it('editor/page/new renders the PageEditorShell (create mode) wrapper', () => {
    const html = stableHtml(renderInRouter(<PageNewRoute loaderData={null} />, '/editor/page/new'))
    expect(html).toContain('placeholder="页面标题"')
    expect(html).toContain('aria-label="URL slug"')
    expect(html).toContain('点击「创建页面」后才会同步到服务器')
    expect(html).toContain('返回列表')
  })
})
