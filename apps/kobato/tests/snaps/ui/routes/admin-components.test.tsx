import { uiMessagesFor } from '@kobato/api/floor/i18n/catalog'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { asRoute } from '@kobato/test/route-test-utils'
import { renderInRouter, stableHtml, testQueryClient } from '@tests/utils/render'
import { beforeEach, describe, expect, it } from 'vitest'

import { rootBootstrapQueryOptions } from '@/lib/root-bootstrap'
import MentionsRouteRaw from '@/routes/admin/analytics/mentions'
import DashboardRouteRaw from '@/routes/admin/dashboard'
import MyProfileRouteRaw from '@/routes/admin/me/profile'
import MySessionsRouteRaw from '@/routes/admin/me/sessions'
import AuditLogRouteRaw from '@/routes/admin/security/audit-log'
import SessionsRouteRaw from '@/routes/admin/security/sessions'

const uiMessagesZhCN = uiMessagesFor('zh-CN')

const MentionsRoute = asRoute(MentionsRouteRaw)
const DashboardRoute = asRoute(DashboardRouteRaw)
const MyProfileRoute = asRoute(MyProfileRouteRaw)
const MySessionsRoute = asRoute(MySessionsRouteRaw)
const AuditLogRoute = asRoute(AuditLogRouteRaw)
const SessionsRoute = asRoute(SessionsRouteRaw)

const BASE_BOOT = {
  admin: true,
  currentUser: { id: '1', name: 'Alice', email: 'alice@example.com', role: 'admin' as const },
  blogSettings: null,
  fonts: null,
  theme: null,
  csrfToken: 'csrf',
  rum: null,
  installState: 'installed' as const,
  i18n: { locale: 'zh-CN' as const, revision: 'r1', messages: uiMessagesZhCN },
}

describe('admin routes — Component SSR renders from query cache', () => {
  beforeEach(() => {
    testQueryClient.clear()
    testQueryClient.setQueryData(rootBootstrapQueryOptions.queryKey, BASE_BOOT)
  })

  it('audit-log renders the AuditLogView chrome with the retention hint from bootstrap settings cache', () => {
    testQueryClient.setQueryData(rootBootstrapQueryOptions.queryKey, {
      ...BASE_BOOT,
      blogSettings: {
        ...TEST_BLOG_SETTINGS_BUNDLE,
        limits: { ...TEST_BLOG_SETTINGS_BUNDLE.limits!, auditLogDbRetentionDays: 42 },
      },
    })
    const html = stableHtml(renderInRouter(<AuditLogRoute />, '/admin/security/audit-log'))
    expect(html).toContain('42')
  })

  it('me/sessions renders each session row and marks the current session', () => {
    testQueryClient.setQueryData(orpcQuery.account.sessions.queryOptions().queryKey, [
      {
        sid: 'abc123',
        userId: 1,
        label: 'Chrome 120 · macOS',
        ip: '127.0.0.1',
        loginAt: new Date('2025-01-01T00:00:00.000Z'),
        lastActiveAt: new Date('2025-01-02T00:00:00.000Z'),
        expiresAt: new Date('2025-02-01T00:00:00.000Z'),
        isCurrent: true,
      },
      {
        sid: 'def456',
        userId: 1,
        label: 'curl 8',
        ip: '10.0.0.1',
        loginAt: new Date('2025-01-01T00:00:00.000Z'),
        lastActiveAt: new Date('2025-01-01T00:00:00.000Z'),
        expiresAt: new Date('2025-02-01T00:00:00.000Z'),
        isCurrent: false,
      },
    ])
    const html = stableHtml(renderInRouter(<MySessionsRoute />, '/admin/me/sessions'))
    expect(html).toContain('Chrome 120 · macOS')
    expect(html).toContain('curl 8')
    expect(html).toContain('当前会话')
  })

  it('security/sessions renders the admin sessions table with user metadata', () => {
    testQueryClient.setQueryData(orpcQuery.admin.users.listSessions.queryOptions().queryKey, [
      {
        sid: 'sess-1',
        userId: 1,
        userName: 'Alice',
        userEmail: 'alice@example.com',
        userRole: 'admin',
        label: 'Chrome 120 · Linux',
        ip: '192.0.2.1',
        loginAt: new Date('2025-01-01T00:00:00.000Z'),
        lastActiveAt: new Date('2025-01-01T00:00:00.000Z'),
        expiresAt: new Date('2025-02-01T00:00:00.000Z'),
        isCurrent: false,
      },
    ])
    const html = stableHtml(renderInRouter(<SessionsRoute />, '/admin/security/sessions'))
    expect(html).toContain('Alice')
    expect(html).toContain('alice@example.com')
  })

  it('me/profile renders the profile card with user identity and comment counts', () => {
    testQueryClient.setQueryData(orpcQuery.account.profile.queryOptions().queryKey, {
      user: {
        id: '1',
        name: 'Bob',
        email: 'bob@example.com',
        link: 'https://bob.example',
        role: 'author',
        badgeName: 'Author',
        badgeColor: '#abc',
        createdAt: '2024-01-01T00:00:00.000Z',
        lastIp: '127.0.0.1',
        lastUa: 'curl/8',
        loginMethod: 'password',
      },
      passkeyEnabled: true,
      mailReady: false,
    })
    testQueryClient.setQueryData(orpcQuery.account.comments.myCounts.queryOptions().queryKey, {
      total: 7,
      pending: 2,
      deleteRequested: 0,
      deleted: 0,
    })
    const html = stableHtml(renderInRouter(<MyProfileRoute />, '/admin/me/profile'))
    expect(html).toContain('Bob')
    expect(html).toContain('bob@example.com')
  })

  it('analytics/mentions renders the empty-state copy when there are no referers', () => {
    testQueryClient.setQueryData(orpcQuery.admin.analytics.mentions.queryOptions({ input: { search: '' } }).queryKey, {
      referers: [],
    })
    const html = stableHtml(renderInRouter(<MentionsRoute />, '/admin/analytics/mentions'))
    expect(html).toContain('反向链接')
    expect(html).toContain('当前时间范围内暂无数据')
  })

  it('analytics/mentions renders referer rows with visit counts', () => {
    testQueryClient.setQueryData(orpcQuery.admin.analytics.mentions.queryOptions({ input: { search: '' } }).queryKey, {
      referers: [
        { name: 'news.example.com', visits: 42, visitors: 30 },
        { name: 'direct', visits: 9, visitors: 8 },
      ],
    })
    const html = stableHtml(renderInRouter(<MentionsRoute />, '/admin/analytics/mentions'))
    expect(html).toContain('news.example.com')
    expect(html).toContain('直接访问')
    expect(html).toContain('42')
  })

  it('dashboard renders the greeting, role label, and stats chrome from query cache', () => {
    testQueryClient.setQueryData(rootBootstrapQueryOptions.queryKey, {
      ...BASE_BOOT,
      currentUser: { id: '3', name: 'Carol', email: 'carol@example.com', role: 'author' },
    })
    testQueryClient.setQueryData(orpcQuery.admin.posts.mySummary.queryOptions().queryKey, {
      draftCount: 3,
      publishedCount: 11,
      recentDrafts: [{ id: '9', title: 'Draft A', updatedAtIso: '2025-01-01T00:00:00.000Z' }],
      recentPublished: [{ id: '8', title: 'Post Z', updatedAtIso: '2025-01-01T00:00:00.000Z' }],
    })
    testQueryClient.setQueryData(orpcQuery.account.comments.myCounts.queryOptions().queryKey, {
      total: 4,
      pending: 1,
      deleteRequested: 0,
      deleted: 0,
    })
    const html = stableHtml(renderInRouter(<DashboardRoute />, '/admin/dashboard'))
    expect(html).toContain('Carol')
    expect(html).toContain('3')
    expect(html).toContain('11')
    expect(html).toContain('Draft A')
    expect(html).toContain('Post Z')
  })
})
