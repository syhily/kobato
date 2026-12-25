import type { AnalyticsHandle } from '@kobato/db/duckdb/connection'

import { commentsMyCountsOutputSchema } from '@kobato/api/contracts/account/comments'
import { adminPendingDashboardDto } from '@kobato/api/contracts/admin/comments'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { comment as commentTable } from '@kobato/db/sqlite/schema/comment'
import { post as postTable } from '@kobato/db/sqlite/schema/post'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { adoptAnalyticsHandle, resetAnalyticsEngine } from '@kobato/server/bootstrap/analytics-lifecycle'
import {
  clearAccessEvents,
  closeTestAnalyticsDb,
  createTestAnalyticsDb,
  seedAccessEvents,
} from '@kobato/server/tests/utils/analytics-db'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { adminSession, authorSession } from '@kobato/server/tests/utils/session'
import { stubRouteRequestContext } from '@tests/utils/orpc-client-mock'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import z from 'zod'

import { queryClient } from '@/lib/query-client'

const adminPendingDashboardSchema = adminPendingDashboardDto
const myCountsSchema = commentsMyCountsOutputSchema
const postsSummarySchema = adminPostsMySummaryOutputSchema
import { adminPostsMySummaryOutputSchema } from '@kobato/api/contracts/admin/posts'

vi.mock('@kobato/sdk/browser/client', async () => {
  const { createOrpcClientMockModule } = await import('@tests/utils/orpc-client-mock')
  return createOrpcClientMockModule()
})

const db = getTestDb()

const CSRF_TOKEN = 'dashboard-duckdb-csrf-token'

function bootstrapSession(session: ReturnType<typeof adminSession>): ReturnType<typeof adminSession> {
  session.set('csrfToken', CSRF_TOKEN)
  return session
}

function clientLoaderArgs(session: ReturnType<typeof adminSession>): Parameters<typeof clientLoader>[0] {
  stubRouteRequestContext({ session, db })
  return testFixture<Parameters<typeof clientLoader>[0]>({ request: new Request('http://localhost/admin') })
}

const analyticsHandle: AnalyticsHandle = await createTestAnalyticsDb()
adoptAnalyticsHandle(analyticsHandle)

const { clientLoader } = await import('@/routes/admin/dashboard')

beforeEach(async () => {
  queryClient.clear()
  await clearAllTables(db)
  await clearAccessEvents(analyticsHandle)
})

afterAll(async () => {
  resetAnalyticsEngine()
  await closeTestAnalyticsDb(analyticsHandle)
})

async function seedPost(
  authorId: number,
  overrides: {
    title: string
    draft?: boolean
    updatedAt: Date
    publishedAt?: Date
  },
): Promise<number> {
  const draft = overrides.draft ?? false
  const rows = await db
    .insert(postTable)
    .values({
      slug: `post-${Math.random().toString(36).slice(2)}`,
      title: overrides.title,
      authorId,

      published: !draft,
      publishedRevisionId: draft ? null : 1,
      updatedAt: overrides.updatedAt,
      publishedAt: overrides.publishedAt ?? overrides.updatedAt,
      visible: true,
    })
    .returning({ id: postTable.id })
  return rows[0].id
}

async function seedComment(userId: number, overrides: Record<string, unknown> = {}): Promise<void> {
  await db.insert(commentTable).values({
    type: 'post',
    ownerId: 1,
    userId,
    content: 'hello',
    ...overrides,
  })
}

async function seedVisits(): Promise<void> {
  const ts = new Date(Date.now() - 10_000)
  await seedAccessEvents(analyticsHandle, [
    { ts, visitorHash: 'a', path: '/', refererHost: 'google.com', country: 'US' },
    { ts, visitorHash: 'a', path: '/post/hello', country: 'US' },
    { ts, visitorHash: 'b', path: '/post/world', country: 'US' },
  ])
}

const viewsOutputSchema = z.looseObject({ points: z.array(z.looseObject({ visits: z.number() })) })

describe('admin dashboard loader prefetch into query cache (real db + real analytics)', () => {
  it('prefetches admin and shared dashboard queries into the query cache on loader run', async () => {
    const draftId = await seedPost(1, {
      title: 'Draft A',
      draft: true,
      updatedAt: new Date('2024-02-01T00:00:00.000Z'),
    })
    await seedPost(1, { title: 'Draft B', draft: true, updatedAt: new Date('2024-01-15T00:00:00.000Z') })
    const publishedId = await seedPost(1, {
      title: 'Published B',
      updatedAt: new Date('2024-02-02T00:00:00.000Z'),
      publishedAt: new Date('2024-02-03T00:00:00.000Z'),
    })
    await seedComment(1)
    await seedComment(1)
    await seedVisits()

    queryClient.clear()
    await clientLoader(clientLoaderArgs(bootstrapSession(adminSession())))

    const [pendingModeration] = queryClient
      .getQueriesData({ queryKey: orpcQuery.admin.comments.listPendingDashboard.key() })
      .map((entry) => entry[1])
    expect(adminPendingDashboardSchema.parse(pendingModeration)).toEqual({
      items: [],
      total: 0,
      hasMore: false,
      counts: { all: 0, approval: 0, deletion: 0 },
    })

    const [visitSummary] = queryClient
      .getQueriesData({ queryKey: orpcQuery.admin.analytics.counters.key() })
      .map((entry) => entry[1])
    expect(visitSummary).toMatchObject({ visits: 3, visitors: 2, referers: 1 })

    const [weeklyTrend] = queryClient
      .getQueriesData({ queryKey: orpcQuery.admin.analytics.views.key() })
      .map((entry) => entry[1])
    const trend = viewsOutputSchema.parse(weeklyTrend)
    expect(trend.points.length).toBeGreaterThan(0)
    expect(trend.points.reduce((sum, point) => sum + point.visits, 0)).toBe(3)

    const mySummary = postsSummarySchema.parse(
      queryClient.getQueryData(orpcQuery.admin.posts.mySummary.queryOptions().queryKey),
    )
    const myCommentCounts = myCountsSchema.parse(
      queryClient.getQueryData(orpcQuery.account.comments.myCounts.queryOptions().queryKey),
    )
    expect(mySummary.draftCount).toBe(2)
    expect(mySummary.publishedCount).toBe(1)
    expect(myCommentCounts.total).toBe(2)
    expect(myCommentCounts.pending).toBe(0)
    expect(mySummary.recentDrafts.map((d) => d.title)).toEqual(['Draft A', 'Draft B'])
    expect(mySummary.recentDrafts[0]?.id).toBe(String(draftId))
    expect(mySummary.recentPublished).toHaveLength(1)
    expect(mySummary.recentPublished[0]?.id).toBe(String(publishedId))
    expect(mySummary.recentPublished[0]?.title).toBe('Published B')
  })

  it('skips admin-only prefetches for an author and still prefetches their own scoped stats', async () => {
    const draftId = await seedPost(3, {
      title: 'Author Draft',
      draft: true,
      updatedAt: new Date('2024-02-01T00:00:00.000Z'),
    })
    await seedPost(3, { title: 'Author Published', updatedAt: new Date('2024-02-02T00:00:00.000Z') })
    await seedComment(3)

    await seedPost(1, { title: 'Admin Draft', draft: true, updatedAt: new Date('2024-02-04T00:00:00.000Z') })
    await seedComment(1)
    await seedVisits()

    queryClient.clear()
    await clientLoader(clientLoaderArgs(bootstrapSession(authorSession())))

    expect(queryClient.getQueriesData({ queryKey: orpcQuery.admin.comments.listPendingDashboard.key() })).toEqual([])
    expect(queryClient.getQueriesData({ queryKey: orpcQuery.admin.analytics.counters.key() })).toEqual([])
    expect(queryClient.getQueriesData({ queryKey: orpcQuery.admin.analytics.views.key() })).toEqual([])

    const mySummary = postsSummarySchema.parse(
      queryClient.getQueryData(orpcQuery.admin.posts.mySummary.queryOptions().queryKey),
    )
    const myCommentCounts = myCountsSchema.parse(
      queryClient.getQueryData(orpcQuery.account.comments.myCounts.queryOptions().queryKey),
    )
    expect(mySummary.draftCount).toBe(1)
    expect(mySummary.publishedCount).toBe(1)
    expect(myCommentCounts.total).toBe(1)
    expect(mySummary.recentDrafts.map((d) => d.id)).toEqual([String(draftId)])
    expect(mySummary.recentPublished).toHaveLength(1)
    expect(mySummary.recentPublished[0]?.title).toBe('Author Published')
  })

  it('redirects anonymous viewers to the signin surface before prefetching any data', async () => {
    queryClient.clear()
    const anonymous = bootstrapSession(adminSession())
    anonymous.unset('user')
    await expect(clientLoader(clientLoaderArgs(anonymous))).rejects.toMatchObject({ status: 302 })
    const businessQueries = queryClient.getQueriesData({ queryKey: orpcQuery.admin.posts.mySummary.key() })
    expect(businessQueries).toEqual([])
    expect(queryClient.getQueriesData({ queryKey: orpcQuery.admin.analytics.counters.key() })).toEqual([])
  })
})
