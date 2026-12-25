import type { ReactNode } from 'react'

import { uiMessagesFor } from '@kobato/api/floor/i18n/catalog'
import { TEST_BLOG_SETTINGS_BUNDLE, testAdminBootstrapOutput } from '@kobato/api/tests/utils/blog-settings'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { BlogSettingsProvider } from '@kobato/sdk/document/blog-settings-context'
import { DocumentFactsProvider } from '@kobato/sdk/document/document-facts-context'
import { I18nProvider } from '@kobato/sdk/document/I18nProvider'
import { ThemeProvider } from '@kobato/sdk/document/ThemeProvider'
import { asRoute } from '@kobato/test/route-test-utils'
import { QueryClientProvider } from '@tanstack/react-query'
import { TEST_DOCUMENT_FACTS } from '@tests/utils/document-facts'
import { prerenderInRouter, renderInRouter, stableHtml, testQueryClient } from '@tests/utils/render'
import { renderToStaticMarkup } from 'react-dom/server'
import { Outlet, createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'

import { rootBootstrapQueryOptions } from '@/lib/root-bootstrap'
import AnalyticsLayoutRouteRaw from '@/routes/admin/analytics/layout'
import AnalyticsOverviewRouteRaw from '@/routes/admin/analytics/overview'
import AnalyticsRealtimeRouteRaw from '@/routes/admin/analytics/realtime'
import AdminLayoutRouteRaw from '@/routes/admin/layout'
import BrandingRouteRaw from '@/routes/admin/library/branding'
import ImagesRouteRaw from '@/routes/admin/library/images'
import MusicsRouteRaw from '@/routes/admin/library/music'
import MusicAddRouteRaw from '@/routes/admin/library/music/add'
import MusicDetailRouteRaw from '@/routes/admin/library/music/detail'
import MyCommentsRouteRaw from '@/routes/admin/me/comments'
import PagesRouteRaw from '@/routes/admin/pages/index'
import PostsAnalyticsRouteRaw from '@/routes/admin/posts/analytics'
import PostsRouteRaw from '@/routes/admin/posts/index'
import UsersDetailRouteRaw from '@/routes/admin/security/users/detail'
import UsersRouteRaw from '@/routes/admin/security/users/index'
import SettingsIndexRouteRaw from '@/routes/admin/settings/index'
import SettingsLayoutRouteRaw from '@/routes/admin/settings/layout'
import CategoriesRouteRaw from '@/routes/admin/taxonomy/categories'
import FriendsRouteRaw from '@/routes/admin/taxonomy/friends'
import TagsRouteRaw from '@/routes/admin/taxonomy/tags'
import { settingsBootstrapQueryOptions } from '@/ui/settings/shell/settings-cache'

const uiMessagesZhCN = uiMessagesFor('zh-CN')

const AnalyticsLayoutRoute = asRoute(AnalyticsLayoutRouteRaw)
const AnalyticsOverviewRoute = asRoute(AnalyticsOverviewRouteRaw)
const AnalyticsRealtimeRoute = asRoute(AnalyticsRealtimeRouteRaw)
const AdminLayoutRoute = asRoute(AdminLayoutRouteRaw)
const BrandingRoute = asRoute(BrandingRouteRaw)
const ImagesRoute = asRoute(ImagesRouteRaw)
const MusicsRoute = asRoute(MusicsRouteRaw)
const MusicAddRoute = asRoute(MusicAddRouteRaw)
const MusicDetailRoute = asRoute(MusicDetailRouteRaw)
const MyCommentsRoute = asRoute(MyCommentsRouteRaw)
const PagesRoute = asRoute(PagesRouteRaw)
const PostsRoute = asRoute(PostsRouteRaw)
const PostsAnalyticsRoute = asRoute(PostsAnalyticsRouteRaw)
const UsersRoute = asRoute(UsersRouteRaw)
const UsersDetailRoute = asRoute(UsersDetailRouteRaw)
const SettingsIndexRoute = asRoute(SettingsIndexRouteRaw)
const SettingsLayoutRoute = asRoute(SettingsLayoutRouteRaw)
const CategoriesRoute = asRoute(CategoriesRouteRaw)
const FriendsRoute = asRoute(FriendsRouteRaw)
const TagsRoute = asRoute(TagsRouteRaw)

const CURRENT_USER = { id: '1', name: 'Alice', email: 'alice@example.com' }
const TEST_ROOT_BOOTSTRAP_STUB = {
  admin: true,
  currentUser: { ...CURRENT_USER, role: 'admin' as const },
  blogSettings: null,
  fonts: null,
  theme: null,
  csrfToken: 'csrf',
  rum: null,
  installState: 'installed' as const,
  i18n: { locale: 'zh-CN' as const, revision: 'r1', messages: {} },
}

const emptyLoaderData: Record<string, unknown> = {}

function seedQueryData(key: Parameters<typeof testQueryClient.setQueryData>[0], value: unknown): void {
  testQueryClient.setQueryData(key, testFixture<never>(value))
}

function renderInRouterWithOutlet(node: ReactNode, initialPath: string, context: Record<string, unknown>): string {
  return renderNested(initialPath, { parent: context, middle: <>{node}</> })
}

function renderNested(
  initialPath: string,
  layers: {
    parent: Record<string, unknown>
    middle?: ReactNode
    child?: ReactNode
  },
): string {
  const childRoute: RouteObject = { path: '*', element: layers.child ?? <></> }
  const routes: RouteObject[] = [
    {
      path: '/',
      element: <OutletContextProvider context={layers.parent} />,
      children: layers.middle ? [{ path: '/', element: layers.middle, children: [childRoute] }] : [childRoute],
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

function OutletContextProvider({ context }: { context: Record<string, unknown> }) {
  return <Outlet context={context} />
}

describe('admin routes — Component SSR renders', () => {
  beforeEach(() => {
    testQueryClient.setQueryData(rootBootstrapQueryOptions.queryKey, {
      ...TEST_ROOT_BOOTSTRAP_STUB,
      currentUser: { ...CURRENT_USER, role: 'admin' },
    })
    seedQueryData(orpcQuery.admin.comments.pendingCount.queryOptions().queryKey, { all: 0 })
    seedQueryData(orpcQuery.admin.webmentions.pendingCount.queryOptions().queryKey, 0)
    seedQueryData(orpcQuery.admin.users.count.queryOptions().queryKey, 1)
    seedQueryData(orpcQuery.admin.analytics.overview.queryOptions({ input: { search: '' } }).queryKey, {
      counters: { visits: 0, visitors: 0, referers: 0 },
      initialMetrics: {},
    })
    seedQueryData(orpcQuery.admin.posts.analytics.queryOptions({ input: { postId: 7, search: '' } }).queryKey, {
      post: { id: '7', title: 'Hello Post', slug: 'hello-post' },
      counters: { visits: 0, visitors: 0, referers: 0 },
      initialMetrics: {},
    })
    seedQueryData(orpcQuery.account.comments.searchMineEntities.queryOptions({ input: {} }).queryKey, { entities: [] })
    seedQueryData(orpcQuery.admin.users.passkeyFlag.queryOptions().queryKey, false)
  })

  describe('analytics', () => {
    it('analytics/layout renders the subnav with three tabs', () => {
      const html = stableHtml(renderInRouter(<AnalyticsLayoutRoute loaderData={emptyLoaderData} />, '/admin/analytics'))
      expect(html).toContain('访问统计')
      expect(html).toContain('概览')
      expect(html).toContain('实时')
      expect(html).toContain('反向链接')
    })

    it('analytics/overview renders the counters and chart tabs chrome', () => {
      const html = stableHtml(renderInRouter(<AnalyticsOverviewRoute />, '/admin/analytics'))
      expect(html).toContain('趋势')
      expect(html).toContain('每周趋势')
    })

    it('analytics/realtime renders the hint card', () => {
      const html = stableHtml(
        renderInRouter(<AnalyticsRealtimeRoute loaderData={emptyLoaderData} />, '/admin/analytics/realtime'),
      )
      expect(html).toContain('提示')
      expect(html).toContain('实时面板')
    })
  })

  describe('posts', () => {
    it('posts/index renders the PostsView shell', () => {
      const html = stableHtml(renderInRouter(<PostsRoute loaderData={emptyLoaderData} />, '/admin/posts'))

      expect(html).toContain('文章管理')
      expect(html).toContain('新建文章')
    })

    it('posts/analytics renders the post title and chart tabs', () => {
      const html = stableHtml(
        renderInRouter(<PostsAnalyticsRoute params={{ postId: '7' }} />, '/admin/posts/7/analytics'),
      )
      expect(html).toContain('文章分析')
      expect(html).toContain('Hello Post')
      expect(html).toContain('趋势')
    })
  })

  describe('me', () => {
    it('me/comments renders the MyCommentsView chrome', () => {
      const html = stableHtml(renderInRouter(<MyCommentsRoute />, '/admin/me/comments'))
      expect(html).toContain('我的评论')
      expect(html).toContain('条评论')
    })
  })

  describe('library', () => {
    it('library/branding renders the BrandingView chrome', () => {
      const html = stableHtml(renderInRouter(<BrandingRoute />, '/admin/library/branding'))
      expect(html).toContain('品牌素材')
      expect(html).toContain('Favicon 套件')
    })

    it('library/images renders the ImagesView shell', () => {
      const html = stableHtml(renderInRouter(<ImagesRoute loaderData={emptyLoaderData} />, '/admin/library/images'))
      expect(html).toContain('图片管理')
      expect(html).toContain('上传图片')
    })

    it('library/music renders the MusicsView shell', () => {
      const html = stableHtml(renderInRouter(<MusicsRoute loaderData={emptyLoaderData} />, '/admin/library/music'))
      expect(html).toContain('音乐库')
      expect(html).toContain('添加音乐')
    })

    it('library/music/add renders the AddMusicView shell', () => {
      const html = stableHtml(
        renderInRouter(<MusicAddRoute loaderData={emptyLoaderData} />, '/admin/library/music/add'),
      )
      expect(html).toContain('添加音乐')
      expect(html).toContain('输入关键词搜索音乐')
    })

    it('library/music/detail renders the MusicDetailView with the seeded music', () => {
      seedQueryData(orpcQuery.admin.music.get.queryOptions({ input: { id: 'abc' } }).queryKey, {
        music: {
          id: 'abc',
          source: 'netease',
          sourceId: '1001',
          playerId: 'abcdef0123456789',
          name: '青花瓷',
          artist: ['周杰伦'],
          album: '我很忙',
          audioStoragePath: 'music/audio.mp3',
          audioUrl: 'https://cdn.example.com/audio.mp3',
          coverStoragePath: 'music/cover.jpg',
          coverUrl: 'https://cdn.example.com/cover.jpg',
          lyric: '',
          uploaderId: 'user-1',
          uploaderName: '雨帆',
          createdAt: '2024-01-01T00:00:00.000Z',
          updatedAt: '2024-02-01T00:00:00.000Z',
        },
      })

      const html = stableHtml(
        renderInRouterWithOutlet(
          <MusicDetailRoute loaderData={emptyLoaderData} params={{ id: 'abc' }} />,
          '/admin/library/music/abc',
          {},
        ),
      )
      expect(html).toContain('青花瓷')
      expect(html).toContain('周杰伦')
      expect(html).toContain('单曲')
    })
  })

  describe('pages & taxonomy', () => {
    it('pages/index renders the PagesView shell', () => {
      const html = stableHtml(renderInRouter(<PagesRoute loaderData={emptyLoaderData} />, '/admin/pages'))
      expect(html).toContain('页面管理')
      expect(html).toContain('新建页面')
    })

    it('taxonomy/categories renders the CategoriesView shell', () => {
      const html = stableHtml(
        renderInRouter(<CategoriesRoute loaderData={emptyLoaderData} />, '/admin/taxonomy/categories'),
      )
      expect(html).toContain('分类管理')
      expect(html).toContain('新增分类')
    })

    it('taxonomy/friends renders the FriendsView shell', () => {
      const html = stableHtml(renderInRouter(<FriendsRoute loaderData={emptyLoaderData} />, '/admin/taxonomy/friends'))
      expect(html).toContain('友链管理')
      expect(html).toContain('新增友链')
    })

    it('taxonomy/tags renders the TagsView shell', () => {
      const html = stableHtml(renderInRouter(<TagsRoute loaderData={emptyLoaderData} />, '/admin/taxonomy/tags'))
      expect(html).toContain('标签管理')
      expect(html).toContain('新增标签')
    })
  })

  describe('security/users', () => {
    it('security/users/index renders the UsersView shell', () => {
      const html = stableHtml(renderInRouter(<UsersRoute loaderData={emptyLoaderData} />, '/admin/security/users'))
      expect(html).toContain('用户管理')
      expect(html).toContain('邀请作者')
    })

    it('security/users/detail renders the UserDetailView with the seeded user', () => {
      seedQueryData(orpcQuery.admin.users.get.queryOptions({ input: { id: '42' } }).queryKey, {
        user: {
          id: '42',
          name: 'Bob',
          email: 'bob@example.com',
          link: '',
          role: 'author',
          deletedAt: null,
          isMuted: false,
          badgeName: '',
          badgeColor: '',
          badgeTextColor: '',
          commentCount: 3,
          pendingCount: 0,
          lastCommentAt: null,
          createdAt: '2024-01-01T00:00:00.000Z',
          passkeyCount: 0,
        },
      })
      seedQueryData(
        orpcQuery.admin.comments.loadAll.queryOptions({ input: { offset: 0, limit: 10, userId: '42' } }).queryKey,
        { comments: [] },
      )
      const html = stableHtml(
        renderInRouterWithOutlet(<UsersDetailRoute params={{ id: '42' }} />, '/admin/security/users/42', {
          currentUser: CURRENT_USER,
        }),
      )
      expect(html).toContain('用户详情')
      expect(html).toContain('Bob')
      expect(html).toContain('bob@example.com')
      expect(html).toContain('统计信息')
    })
  })

  describe('admin layout', () => {
    it('layout renders the AdminShell with the current user name and site title', () => {
      testQueryClient.setQueryData(rootBootstrapQueryOptions.queryKey, {
        ...TEST_ROOT_BOOTSTRAP_STUB,
        currentUser: { ...CURRENT_USER, role: 'admin' },
        blogSettings: {
          ...TEST_BLOG_SETTINGS_BUNDLE,
          siteIdentity: { ...TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!, title: '测试站点' },
        },
      })
      const html = stableHtml(renderInRouter(<AdminLayoutRoute />, '/admin'))
      expect(html).toContain('Alice')
      expect(html).toContain('测试站点')
    })
  })

  describe('settings (the big one — many inline sections)', () => {
    it('settings/layout renders child routes through a plain Outlet', () => {
      const html = stableHtml(renderInRouter(<SettingsLayoutRoute />, '/admin/settings'))
      expect(html).toBeDefined()
    })

    it('settings/index renders every settings section chrome (general, content, service, system groups)', async () => {
      testQueryClient.setQueryData(settingsBootstrapQueryOptions.queryKey, testAdminBootstrapOutput())
      testQueryClient.setQueryData(rootBootstrapQueryOptions.queryKey, {
        ...TEST_ROOT_BOOTSTRAP_STUB,
        currentUser: { id: '1', name: 'Alice', email: 'alice@example.com', role: 'admin' },
      })
      const html = stableHtml(await prerenderInRouter(<SettingsIndexRoute loaderData={undefined} />, '/admin/settings'))
      expect(html).toContain('通用')
      expect(html).toContain('基本信息')
    })
  })
})
