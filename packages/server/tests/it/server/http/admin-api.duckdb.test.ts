import type { AnalyticsHandle } from '@kobato/db/duckdb/connection'

import { accountSessionsOutputSchema } from '@kobato/api/contracts/account/self'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { comment as commentTable } from '@kobato/db/sqlite/schema/comment'
import { setting } from '@kobato/db/sqlite/schema/config'
import { post as postTable } from '@kobato/db/sqlite/schema/post'
import { session as sessionTable } from '@kobato/db/sqlite/schema/session'
import { user as userTable } from '@kobato/db/sqlite/schema/user'
import { webmention as webmentionTable } from '@kobato/db/sqlite/schema/webmention'
import { adoptAnalyticsHandle, resetAnalyticsEngine } from '@kobato/server/bootstrap/analytics-lifecycle'
import {
  clearAccessEvents,
  closeTestAnalyticsDb,
  createTestAnalyticsDb,
  seedAccessEvents,
} from '@kobato/server/tests/utils/analytics-db'
import { resetBlogSettingsForTests, setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeAuthedCtx, makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { callRpc, parseRpcJson } from '@kobato/server/tests/utils/rpc-call'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import z from 'zod'

const rpcResultSchema1 = z.looseObject({
  user: z.record(z.string(), z.json()),
  passkeyEnabled: z.boolean(),
  mailReady: z.boolean(),
})
const rpcResultSchema2 = z.looseObject({
  code: verbatimStringSchema,
  status: z.optional(z.number()),
})
const rpcResultSchema4 = z.number()
const rpcResultSchema5 = z.boolean()
const rpcResultSchema6 = z.looseObject({ all: z.number() })
const rpcResultSchema7 = z.array(
  z.looseObject({
    sid: verbatimStringSchema,
    userName: verbatimStringSchema,
    userEmail: verbatimStringSchema,
    userRole: verbatimStringSchema,
    label: verbatimStringSchema,
  }),
)
const rpcResultSchema8 = z.looseObject({
  total: z.number(),
  pending: z.number(),
  deleteRequested: z.number(),
  deleted: z.number(),
})
const rpcResultSchema9 = z.looseObject({ value: verbatimStringSchema, label: verbatimStringSchema })
const rpcResultSchema10 = z.null()
const rpcResultSchema11 = z.looseObject({
  draftCount: z.number(),
  publishedCount: z.number(),
  recentDrafts: z.array(
    z.looseObject({ id: verbatimStringSchema, title: verbatimStringSchema, updatedAtIso: verbatimStringSchema }),
  ),
  recentPublished: z.array(
    z.looseObject({ id: verbatimStringSchema, title: verbatimStringSchema, updatedAtIso: verbatimStringSchema }),
  ),
})
const rpcResultSchema12 = z.looseObject({
  post: z.looseObject({ id: verbatimStringSchema, title: verbatimStringSchema }),
  counters: z.looseObject({ visits: z.number(), visitors: z.number(), referers: z.number() }),
})
const rpcResultSchema13 = z.looseObject({
  post: z.looseObject({ id: verbatimStringSchema }),
  counters: z.looseObject({ visits: z.number() }),
})
const rpcResultSchema14 = z.looseObject({ post: z.looseObject({ id: verbatimStringSchema }) })
const rpcResultSchema15 = z.looseObject({
  counters: z.looseObject({ visits: z.number(), visitors: z.number(), referers: z.number() }),
  initialMetrics: z.record(
    z.string(),
    z.array(z.looseObject({ name: verbatimStringSchema, visits: z.number(), visitors: z.number() })),
  ),
})
const rpcResultSchema16 = z.looseObject({
  referers: z.array(z.looseObject({ name: verbatimStringSchema, visits: z.number(), visitors: z.number() })),
})
const rpcResultSchema17 = z.looseObject({
  bundle: z.looseObject({
    siteIdentity: z.looseObject({ title: verbatimStringSchema }),
    assets: z.looseObject({
      secretAccessKeyMask: z.union([verbatimStringSchema, z.null()]),
      storage: z.looseObject({ endpoint: verbatimStringSchema }),
    }),
  }),
  timeZones: z.array(verbatimStringSchema),
  masks: z.looseObject({ assetsSecretAccessKeyMask: z.union([verbatimStringSchema, z.null()]) }),
})

const db = getTestDb()

const analyticsHandle: AnalyticsHandle = await createTestAnalyticsDb()
adoptAnalyticsHandle(analyticsHandle)

beforeEach(async () => {
  await clearAllTables(db)
  await clearAccessEvents(analyticsHandle)
})

afterAll(async () => {
  resetAnalyticsEngine()
  await closeTestAnalyticsDb(analyticsHandle)
})

async function seedUser(opts: Partial<typeof userTable.$inferInsert> = {}): Promise<number> {
  const rows = await db
    .insert(userTable)
    .values({
      name: opts.name ?? 'User',
      email: opts.email ?? `user-${Math.random().toString(36).slice(2)}@example.com`,
      password: opts.password ?? 'hashed',
      role: opts.role ?? 'admin',
      ...opts,
    })
    .returning({ id: userTable.id })
  return rows[0]!.id
}

async function seedSession(sid: string, userId: number): Promise<void> {
  await db.insert(sessionTable).values({
    id: sid,
    userId,
    data: {},
    userAgent: 'vitest',
    ip: '127.0.0.1',
    loginAt: new Date('2024-01-01T00:00:00.000Z'),
    lastActiveAt: new Date('2024-01-02T00:00:00.000Z'),
    expiresAt: new Date(Date.now() + 3_600_000),
  })
}

async function seedPost(opts: Partial<typeof postTable.$inferInsert> = {}): Promise<number> {
  const rows = await db
    .insert(postTable)
    .values({
      slug: opts.slug ?? `post-${Math.random().toString(36).slice(2)}`,
      title: opts.title ?? 'Untitled',
      authorId: opts.authorId ?? 1,
      published: opts.published ?? true,
      publishedRevisionId: opts.publishedRevisionId ?? 1,
      updatedAt: opts.updatedAt ?? new Date('2024-01-01'),
      publishedAt: opts.publishedAt ?? new Date('2024-01-01'),
      visible: opts.visible ?? true,
      ...opts,
    })
    .returning({ id: postTable.id })
  return rows[0]!.id
}

async function seedComment(userId: number, overrides: Partial<typeof commentTable.$inferInsert> = {}): Promise<void> {
  await db.insert(commentTable).values({
    type: 'post',
    ownerId: 1,
    userId,
    content: 'hello',
    ...overrides,
  })
}

describe('account.profile', () => {
  it('returns the profile plus the passkey/mail feature switches for an authed user', async () => {
    const id = await seedUser({ name: 'Admin', email: 'admin@example.com', role: 'admin' })

    const res = await callRpc('/account/profile', undefined, makeAuthedCtx({ db, userId: String(id) }))
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema1)

    expect(json.user).toMatchObject({
      id: String(id),
      name: 'Admin',
      email: 'admin@example.com',
      role: 'admin',
      loginMethod: 'password',
    })
    expect(json.passkeyEnabled).toBe(false)
    expect(json.mailReady).toBe(false)
  })

  it('answers UNAUTHORIZED for anonymous callers', async () => {
    const res = await callRpc('/account/profile', undefined, makePublicCtx({ db }))
    expect(res.status).toBe(401)
    const awaited1 = await parseRpcJson(res, rpcResultSchema2)
    expect(awaited1.code).toBe('UNAUTHORIZED')
  })
})

describe('account.sessions', () => {
  it('returns the session rows of the caller with server-rendered labels, other users excluded', async () => {
    const me = await seedUser({ name: 'Me' })
    const other = await seedUser({ name: 'Other' })
    await seedSession('sess-mine', me)
    await seedSession('sess-mine-2', me)
    await seedSession('sess-other', other)

    const res = await callRpc('/account/sessions', undefined, makeAuthedCtx({ db, userId: String(me) }))
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, accountSessionsOutputSchema)

    expect(json.map((s) => s.sid).sort()).toEqual(['sess-mine', 'sess-mine-2'])
    expect(json[0]!.userId).toBe(me)
    expect(json[0]!.label).toBe('vitest')
    expect(json.find((s) => s.sid === 'sess-mine')?.loginAt.toISOString()).toBe('2024-01-01T00:00:00.000Z')
  })
})

describe('admin badge endpoints (count / passkeyFlag / pendingCounts)', () => {
  it('admin.users.count returns every user row', async () => {
    await seedUser({ role: 'admin' })
    await seedUser({ role: 'author' })

    const res = await callRpc('/admin/users/count', undefined, makeAuthedCtx({ db }))
    expect(res.status).toBe(200)
    expect(await parseRpcJson(res, rpcResultSchema4)).toBe(2)
  })

  it('admin.users.passkeyFlag mirrors the in-process passkey switch', async () => {
    const off = await callRpc('/admin/users/passkeyFlag', undefined, makeAuthedCtx({ db }))
    expect(await parseRpcJson(off, rpcResultSchema5)).toBe(false)

    const security = TEST_BLOG_SETTINGS_BUNDLE.security!
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      security: {
        ...security,
        csrf: { ...security.csrf },
        cors: { ...security.cors },
        passkey: { enabled: true },
      },
    })
    const on = await callRpc('/admin/users/passkeyFlag', undefined, makeAuthedCtx({ db }))
    expect(await parseRpcJson(on, rpcResultSchema5)).toBe(true)
  })

  it('admin.comments.pendingCount counts approval + deletion pending rows', async () => {
    await seedComment(1, { isPending: true })
    await seedComment(1, { deleteRequestedAt: new Date('2024-01-05') })
    await seedComment(1, {})
    await seedComment(1, { isPending: true, deletedAt: new Date(Date.now() - 60_000) })

    const res = await callRpc('/admin/comments/pendingCount', undefined, makeAuthedCtx({ db }))
    expect(res.status).toBe(200)
    expect(await parseRpcJson(res, rpcResultSchema6)).toEqual({ all: 2 })
  })

  it('admin.webmentions.pendingCount counts pending mention rows', async () => {
    await db.insert(webmentionTable).values([
      {
        sourceUrl: 'https://a.example/1',
        targetUrl: 'https://blog.example/posts/1',
        targetType: 'post',
        targetOwnerId: 1,
        status: 'pending',
      },
      {
        sourceUrl: 'https://b.example/2',
        targetUrl: 'https://blog.example/posts/1',
        targetType: 'post',
        targetOwnerId: 1,
        status: 'pending',
      },
      {
        sourceUrl: 'https://c.example/3',
        targetUrl: 'https://blog.example/posts/1',
        targetType: 'post',
        targetOwnerId: 1,
        status: 'approved',
      },
    ])

    const res = await callRpc('/admin/webmentions/pendingCount', undefined, makeAuthedCtx({ db }))
    expect(res.status).toBe(200)
    expect(await parseRpcJson(res, rpcResultSchema4)).toBe(2)
  })

  it('rejects authors with FORBIDDEN on every admin-only badge endpoint', async () => {
    const paths = [
      '/admin/users/count',
      '/admin/users/passkeyFlag',
      '/admin/users/listSessions',
      '/admin/comments/pendingCount',
      '/admin/webmentions/pendingCount',
    ]
    for (const path of paths) {
      const res = await callRpc(path, undefined, makeAuthedCtx({ db, role: 'author' }))
      expect(res.status).toBe(403)
      const json = await parseRpcJson(res, rpcResultSchema2)
      expect(json.code).toBe('FORBIDDEN')
    }
  })
})

describe('admin.users.listSessions', () => {
  it('returns every live session joined to its user', async () => {
    const admin = await seedUser({ name: 'Admin', email: 'admin@example.com', role: 'admin' })
    const author = await seedUser({ name: 'Author', email: 'author@example.com', role: 'author' })
    await seedSession('sess-admin', admin)
    await seedSession('sess-author', author)

    const res = await callRpc('/admin/users/listSessions', undefined, makeAuthedCtx({ db, userId: String(admin) }))
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema7)

    expect(json.map((s) => s.sid).sort()).toEqual(['sess-admin', 'sess-author'])
    expect(json.find((s) => s.sid === 'sess-admin')).toMatchObject({
      userName: 'Admin',
      userEmail: 'admin@example.com',
      userRole: 'admin',
      label: 'vitest',
    })
  })
})

describe('comments.myCounts', () => {
  it('returns the full { total, pending, deleteRequested, deleted } tuple', async () => {
    const me = await seedUser({ name: 'Me' })
    await seedComment(me, { isPending: true })
    await seedComment(me, { deleteRequestedAt: new Date('2024-01-05') })
    await seedComment(me, { deletedAt: new Date(Date.now() - 60_000) })
    await seedComment(me, {})
    await seedComment(999, { isPending: true })

    const res = await callRpc('/account/comments/myCounts', undefined, makeAuthedCtx({ db, userId: String(me) }))
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema8)
    expect(json).toEqual({ total: 4, pending: 1, deleteRequested: 1, deleted: 1 })
  })
})

describe('comments.resolveEntity', () => {
  it('resolves an existing entity key to its value/label pair', async () => {
    await seedPost({ slug: 'hello', title: 'Hello' })

    const res = await callRpc('/account/comments/resolveEntity', { entity: 'post:1' }, makeAuthedCtx({ db }))
    expect(res.status).toBe(200)
    expect(await parseRpcJson(res, rpcResultSchema9)).toEqual({ value: 'post:1', label: 'Hello' })
  })

  it('answers null for unknown or malformed keys', async () => {
    await seedPost({ slug: 'hello', title: 'Hello' })

    const missing = await callRpc('/account/comments/resolveEntity', { entity: 'post:999' }, makeAuthedCtx({ db }))
    expect(await parseRpcJson(missing, rpcResultSchema10)).toBeNull()

    const malformed = await callRpc('/account/comments/resolveEntity', { entity: 'not-a-key' }, makeAuthedCtx({ db }))
    expect(await parseRpcJson(malformed, rpcResultSchema10)).toBeNull()
  })

  it('answers UNAUTHORIZED for anonymous callers', async () => {
    const res = await callRpc('/account/comments/resolveEntity', { entity: 'post:1' }, makePublicCtx({ db }))
    expect(res.status).toBe(401)
    const awaited2 = await parseRpcJson(res, rpcResultSchema2)
    expect(awaited2.code).toBe('UNAUTHORIZED')
  })
})

describe('admin.posts.mySummary', () => {
  it('scopes counts and recent lists to the calling author', async () => {
    await seedPost({
      title: 'Mine Draft A',
      authorId: 3,
      published: false,
      publishedRevisionId: null,
      updatedAt: new Date('2024-02-01T00:00:00.000Z'),
    })
    await seedPost({
      title: 'Mine Draft B',
      authorId: 3,
      published: false,
      publishedRevisionId: null,
      updatedAt: new Date('2024-01-15T00:00:00.000Z'),
    })
    await seedPost({
      title: 'Mine Published',
      authorId: 3,
      publishedAt: new Date('2024-02-03T00:00:00.000Z'),
    })
    await seedPost({
      title: 'Their Draft',
      authorId: 1,
      published: false,
      publishedRevisionId: null,
      updatedAt: new Date('2024-02-04T00:00:00.000Z'),
    })
    await seedPost({
      title: 'Their Published',
      authorId: 1,
      publishedAt: new Date('2024-02-05T00:00:00.000Z'),
    })

    const res = await callRpc('/admin/posts/mySummary', undefined, makeAuthedCtx({ db, userId: '3', role: 'author' }))
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema11)

    expect(json.draftCount).toBe(2)
    expect(json.publishedCount).toBe(1)
    expect(json.recentDrafts.map((p) => p.title)).toEqual(['Mine Draft A', 'Mine Draft B'])
    expect(json.recentPublished.map((p) => p.title)).toEqual(['Mine Published'])
  })

  it('answers UNAUTHORIZED for anonymous callers', async () => {
    const res = await callRpc('/admin/posts/mySummary', undefined, makePublicCtx({ db }))
    expect(res.status).toBe(401)
    const awaited3 = await parseRpcJson(res, rpcResultSchema2)
    expect(awaited3.code).toBe('UNAUTHORIZED')
  })
})

describe('admin.posts.analytics', () => {
  it('returns the post DTO plus the entity-scoped overview', async () => {
    const postId = await seedPost({ slug: 'analytics-post', title: 'Analytics Post' })
    const ts = new Date(Date.now() - 10_000)
    await seedAccessEvents(analyticsHandle, [
      {
        ts,
        visitorHash: 'a',
        path: '/posts/analytics-post',
        entityType: 'post',
        entityId: postId,
        refererHost: 'google.com',
        country: 'US',
      },
      { ts, visitorHash: 'b', path: '/posts/analytics-post', entityType: 'post', entityId: postId, country: 'US' },
      { ts, visitorHash: 'c', path: '/other', entityType: 'post', entityId: postId + 100, country: 'US' },
    ])

    const res = await callRpc('/admin/posts/analytics', { postId, search: '' }, makeAuthedCtx({ db }))
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema12)

    expect(json.post.id).toBe(String(postId))
    expect(json.post.title).toBe('Analytics Post')
    expect(json.counters).toEqual({ visits: 2, visitors: 2, referers: 1 })
  })

  it('answers NOT_FOUND for a missing post', async () => {
    const res = await callRpc('/admin/posts/analytics', { postId: 999, search: '' }, makeAuthedCtx({ db }))
    expect(res.status).toBe(404)
    const awaited4 = await parseRpcJson(res, rpcResultSchema2)
    expect(awaited4.code).toBe('NOT_FOUND')
  })

  it('answers NOT_FOUND when an author asks for another author’s post', async () => {
    const postId = await seedPost({ slug: 'someone-elses', title: 'Theirs', authorId: 1 })

    const res = await callRpc(
      '/admin/posts/analytics',
      { postId, search: '' },
      makeAuthedCtx({ db, userId: '3', role: 'author' }),
    )
    expect(res.status).toBe(404)
    const awaited5 = await parseRpcJson(res, rpcResultSchema2)
    expect(awaited5.code).toBe('NOT_FOUND')
  })

  it('lets an author read analytics for their own post', async () => {
    const postId = await seedPost({ slug: 'mine-analytics', title: 'Mine', authorId: 3 })
    await seedAccessEvents(analyticsHandle, [
      {
        ts: new Date(Date.now() - 10_000),
        visitorHash: 'a',
        path: '/posts/mine-analytics',
        entityType: 'post',
        entityId: postId,
        country: 'US',
      },
    ])

    const res = await callRpc(
      '/admin/posts/analytics',
      { postId, search: '' },
      makeAuthedCtx({ db, userId: '3', role: 'author' }),
    )
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema13)
    expect(json.post.id).toBe(String(postId))
    expect(json.counters.visits).toBe(1)
  })

  it('keeps admins unrestricted on another author’s post analytics', async () => {
    const postId = await seedPost({ slug: 'author-owned', title: 'Author Owned', authorId: 3 })

    const res = await callRpc(
      '/admin/posts/analytics',
      { postId, search: '' },
      makeAuthedCtx({ db, userId: '1', role: 'admin' }),
    )
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema14)
    expect(json.post.id).toBe(String(postId))
  })

  it('answers UNAUTHORIZED for anonymous callers', async () => {
    const res = await callRpc('/admin/posts/analytics', { postId: 1, search: '' }, makePublicCtx({ db }))
    expect(res.status).toBe(401)
    const awaited6 = await parseRpcJson(res, rpcResultSchema2)
    expect(awaited6.code).toBe('UNAUTHORIZED')
  })
})

describe('admin.analytics.overview', () => {
  it('returns the counters/initialMetrics fan-out for the default range', async () => {
    const ts = new Date(Date.now() - 10_000)
    await seedAccessEvents(analyticsHandle, [
      { ts, visitorHash: 'a', path: '/', refererHost: 'google.com', country: 'US' },
      { ts, visitorHash: 'a', path: '/post/hello', country: 'US' },
      { ts, visitorHash: 'b', path: '/post/world', country: 'US' },
    ])

    const res = await callRpc('/admin/analytics/overview', { search: '' }, makeAuthedCtx({ db }))
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema15)

    expect(json.counters).toEqual({ visits: 3, visitors: 2, referers: 1 })
    expect('views' in json).toBe(false)
    expect(Object.keys(json.initialMetrics).sort()).toEqual(['country', 'device', 'language', 'os', 'referer'])
  })

  it('rejects authors with FORBIDDEN', async () => {
    const res = await callRpc('/admin/analytics/overview', { search: '' }, makeAuthedCtx({ db, role: 'author' }))
    expect(res.status).toBe(403)
    const awaited7 = await parseRpcJson(res, rpcResultSchema2)
    expect(awaited7.code).toBe('FORBIDDEN')
  })
})

describe('admin.analytics.mentions', () => {
  it('returns the top referer hosts for the parsed range, unlabeled rows bucketed as (unknown)', async () => {
    const ts = new Date(Date.now() - 10_000)
    await seedAccessEvents(analyticsHandle, [
      { ts, visitorHash: 'a', path: '/', refererHost: 'google.com', country: 'US' },
      { ts, visitorHash: 'b', path: '/', refererHost: 'google.com', country: 'US' },
      { ts, visitorHash: 'c', path: '/', refererHost: 'twitter.com', country: 'US' },
      { ts, visitorHash: 'd', path: '/', country: 'US' },
    ])

    const res = await callRpc('/admin/analytics/mentions', { search: '' }, makeAuthedCtx({ db }))
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema16)

    expect(json.referers.map((r) => r.name).sort()).toEqual(['(unknown)', 'google.com', 'twitter.com'])
    expect(json.referers.find((r) => r.name === 'google.com')).toMatchObject({ visits: 2, visitors: 2 })
  })

  it('rejects authors with FORBIDDEN', async () => {
    const res = await callRpc('/admin/analytics/mentions', { search: '' }, makeAuthedCtx({ db, role: 'author' }))
    expect(res.status).toBe(403)
    const awaited8 = await parseRpcJson(res, rpcResultSchema2)
    expect(awaited8.code).toBe('FORBIDDEN')
  })
})

describe('admin.settings.bootstrap', () => {
  it('hydrates + backfills the bundle, redacts secrets, and lists timezones', async () => {
    resetBlogSettingsForTests()
    await db.insert(setting).values([
      { scope: 'blog.general', data: TEST_BLOG_SETTINGS_BUNDLE.siteIdentity! },
      { scope: 'blog.assets', data: TEST_BLOG_SETTINGS_BUNDLE.assets! },
    ])

    const res = await callRpc('/admin/settings/bootstrap', undefined, makeAuthedCtx({ db }))
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema17)

    expect(json.bundle.siteIdentity.title).toBe('且听书吟')
    expect(json.bundle.assets.secretAccessKeyMask).toBe('test')
    expect(json.masks.assetsSecretAccessKeyMask).toBe('test')
    expect(json.timeZones.length).toBeGreaterThan(0)
    expect(json.timeZones).toContain('Asia/Shanghai')
  })

  it('answers SERVICE_UNAVAILABLE before installation', async () => {
    resetBlogSettingsForTests()

    const res = await callRpc('/admin/settings/bootstrap', undefined, makeAuthedCtx({ db }))
    expect(res.status).toBe(503)
    const json = await parseRpcJson(res, rpcResultSchema2)
    expect(json.code).toBe('SERVICE_UNAVAILABLE')
  })
})
