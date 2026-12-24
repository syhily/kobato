import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { makeCommentBody } from '@kobato/api/tests/utils/catalog'
import { sqliteOf } from '@kobato/db/sqlite/database'
import { comment } from '@kobato/db/sqlite/schema/comment'
import { auditLog } from '@kobato/db/sqlite/schema/config'
import { metric } from '@kobato/db/sqlite/schema/metric'
import { post } from '@kobato/db/sqlite/schema/post'
import { user } from '@kobato/db/sqlite/schema/user'
import { call } from '@orpc/server'
import { eq } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { serializeCommentTokensCookie } from '../../../../../src/domains/comments/services/comment-token'
import { approveCommentById } from '../../../../../src/domains/comments/services/moderate'
import { issueCommentToken } from '../../../../../src/domains/comments/services/token-store'
import { extractRequestFacts } from '../../../../../src/http/request/request-facts'
import { initAllBatchers, resetAllBatchers } from '../../../../../src/infra/db/batcher-registry'
import { __resetRateLimitsForTests } from '../../../../../src/infra/rate-limit'
import { setBlogSettingsBundleForTests } from '../../../../utils/blog-settings'
import { clearAllTables, getTestDatabaseHandle, getTestDb } from '../../../../utils/integration-db'
import { makePublicCtx } from '../../../../utils/mock-ctx'

const emailModule = await import('../../../../../src/domains/comments/services/email')
vi.spyOn(emailModule, 'sendApprovedComment')
vi.spyOn(emailModule, 'sendNewComment')
vi.spyOn(emailModule, 'sendNewReply')

afterAll(() => {
  vi.restoreAllMocks()
})

const publicQuery = await import('../../../../../src/domains/comments/services/public-query')
const loadCommentsSpy = vi.spyOn(publicQuery, 'loadComments')
const { avatarRouter } = await import('../../../../../src/http/controllers/public/avatar.controller')
const { commentsPublicRouter } = await import('../../../../../src/http/controllers/public/comments-public.controller')
const commentsRouter = commentsPublicRouter
const { commentsTokenRouter } = await import('../../../../../src/http/controllers/public/comments-token.controller')
const { likesRouter } = await import('../../../../../src/http/controllers/public/likes.controller')

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
  __resetRateLimitsForTests()
  initAllBatchers(getTestDatabaseHandle())
  vi.clearAllMocks()
})

afterEach(async () => {
  await resetAllBatchers()
})

async function seedUser(opts: Partial<typeof user.$inferInsert> = {}): Promise<number> {
  const rows = await sqliteOf(db)
    .insert(user)
    .values({
      name: opts.name ?? 'Alice',
      email: opts.email ?? `alice-${Math.random().toString(36).slice(2)}@example.com`,
      password: 'hashed',
      ...opts,
    })
    .returning({ id: user.id })
  return rows[0]!.id
}

async function seedPost(slug: string): Promise<number> {
  const rows = await sqliteOf(db)
    .insert(post)
    .values({
      slug,
      title: `Post ${slug}`,
      summary: '',
      published: true,
      publishedRevisionId: 1,
    })
    .returning({ id: post.id })
  return rows[0]!.id
}

async function seedMetricRow(type: 'post' | 'page', ownerId: number, publicId: string): Promise<string> {
  await sqliteOf(db).insert(metric).values({ type, ownerId, publicId, voteUp: 0, pv: 0 })
  return publicId
}

async function seedComment(opts: Partial<typeof comment.$inferInsert> = {}): Promise<number> {
  const rows = await sqliteOf(db)
    .insert(comment)
    .values({
      type: opts.type ?? 'post',
      ownerId: opts.ownerId ?? 1,
      userId: opts.userId ?? 1,
      content: opts.content ?? 'hello',
      body: opts.body ?? makeCommentBody('hello'),
      rid: opts.rid ?? 0,
      rootId: opts.rootId ?? 0,
      isPending: opts.isPending ?? false,
      ...opts,
    })
    .returning({ id: comment.id })
  return rows[0]!.id
}

const validBody = makeCommentBody('hello')

function makeValidReplyInput() {
  return {
    page_key: 'pub-reply',
    name: 'Alice',
    email: 'alice@example.com',
    body: validBody,
  }
}

function makePublicCtxWithCookie(cookie: string): ReturnType<typeof makePublicCtx> {
  const request = new Request('http://localhost/rpc', { headers: { cookie } })
  const ctx = makePublicCtx({ db })
  ctx.request = request
  ctx.requestFacts = extractRequestFacts(request)
  return ctx
}

async function makeTokenCtx(commentId: number, userId: number): Promise<ReturnType<typeof makePublicCtx>> {
  const token = await issueCommentToken(db, commentId, userId, 'pk-edit', 600)
  const cookie = serializeCommentTokensCookie({
    'pk-edit': [{ token, expiresAt: Date.now() + 600_000 }],
  })
  return makePublicCtxWithCookie(cookie)
}

async function readComment(id: number) {
  const [row] = await sqliteOf(db).select().from(comment).where(eq(comment.id, id))
  return row
}

describe('likesRouter.increase', () => {
  it('throws TOO_MANY_REQUESTS when the per-IP rate limit is exceeded', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      rateLimit: {
        ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!,
        like: { windowSeconds: 60, maxAttempts: 0 },
      },
    })
    const ctx = makePublicCtx({ db, clientAddress: '1.2.3.4' })
    await expect(call(likesRouter.increase, { key: 'pk-1' }, { context: ctx })).rejects.toMatchObject({
      code: 'TOO_MANY_REQUESTS',
    })
  })

  it('increments the counter and issues a token against the real metric row', async () => {
    const pid = await seedPost('likeable')
    await seedMetricRow('post', pid, 'pk-like')
    const ctx = makePublicCtx({ db, clientAddress: '1.2.3.4' })

    const first = await call(likesRouter.increase, { key: 'pk-like' }, { context: ctx })
    expect(first).toMatchObject({ key: 'pk-like', likes: 1 })
    expect(first.token).toMatch(/^[A-Za-z0-9_-]{64}$/)

    const second = await call(likesRouter.increase, { key: 'pk-like' }, { context: ctx })
    expect(second.likes).toBe(2)
    expect(second.token).not.toBe(first.token)
  })
})

describe('likesRouter.decrease', () => {
  it('consumes the token and returns the decremented count', async () => {
    const pid = await seedPost('unlikeable')
    await seedMetricRow('post', pid, 'pk-unlike')
    const ctx = makePublicCtx({ db, clientAddress: '1.2.3.4' })

    const { token } = await call(likesRouter.increase, { key: 'pk-unlike' }, { context: ctx })
    const result = await call(likesRouter.decrease, { key: 'pk-unlike', token: token! }, { context: ctx })
    expect(result).toMatchObject({ key: 'pk-unlike', likes: 0 })
  })

  it('rejects with BAD_REQUEST when the token is stale instead of reporting a phantom count', async () => {
    const pid = await seedPost('stale-unlike')
    await seedMetricRow('post', pid, 'pk-stale')
    const ctx = makePublicCtx({ db, clientAddress: '1.2.3.4' })

    await call(likesRouter.increase, { key: 'pk-stale' }, { context: ctx })
    await expect(
      call(likesRouter.decrease, { key: 'pk-stale', token: 'never-issued' }, { context: ctx }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' })
  })

  it('rejects when the same token is unliked twice', async () => {
    const pid = await seedPost('double-unlike')
    await seedMetricRow('post', pid, 'pk-double')
    const ctx = makePublicCtx({ db, clientAddress: '1.2.3.4' })

    const { token } = await call(likesRouter.increase, { key: 'pk-double' }, { context: ctx })
    await call(likesRouter.decrease, { key: 'pk-double', token: token! }, { context: ctx })
    await expect(
      call(likesRouter.decrease, { key: 'pk-double', token: token! }, { context: ctx }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' })
  })
})

describe('avatarRouter.find', () => {
  it('returns the resolved avatar URL for non-QQ email', async () => {
    const ctx = makePublicCtx({ db })
    const res = await call(avatarRouter.find, { email: 'someone@example.com' }, { context: ctx })
    expect(res.avatar).toMatch(/^\/images\/avatar\/[0-9a-f]{64}\.png\?s=120$/)
  })
})

describe('commentsRouter.loadComments', () => {
  it('throws NOT_FOUND when the metric public_id has no matching target', async () => {
    const ctx = makePublicCtx({ db })
    await expect(
      call(commentsRouter.loadComments, { page_key: 'missing', offset: 0 }, { context: ctx }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('throws BAD_GATEWAY when the comment loader fails', async () => {
    const pid = await seedPost('gateway')
    await seedMetricRow('post', pid, 'pk-gateway')
    loadCommentsSpy.mockResolvedValueOnce(null)
    const ctx = makePublicCtx({ db })
    await expect(
      call(commentsRouter.loadComments, { page_key: 'pk-gateway', offset: 0 }, { context: ctx }),
    ).rejects.toMatchObject({ code: 'BAD_GATEWAY' })
  })

  it('loads the approved thread for a seeded page', async () => {
    const uid = await seedUser({ name: 'Alice', email: 'alice@example.com' })
    const pid = await seedPost('threaded')
    await seedMetricRow('post', pid, 'pk-thread')
    await seedComment({ userId: uid, ownerId: pid, content: 'first', isPending: false })
    await seedComment({ userId: uid, ownerId: pid, content: 'pending', isPending: true })

    const ctx = makePublicCtx({ db })
    const res = await call(commentsRouter.loadComments, { page_key: 'pk-thread', offset: 0 }, { context: ctx })

    expect(res.comments).toHaveLength(1)
    expect(res.comments[0]).toMatchObject({ name: 'Alice', isPending: false })
    expect(res.next).toBe(false)
    expect(loadCommentsSpy).toHaveBeenCalled()
  })
})

describe('commentsRouter.replyComment', () => {
  it('rate-limits before oRPC validates the markdown body (limiter ordered ahead of .input)', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      rateLimit: {
        ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!,
        comment: { windowSeconds: 60, maxAttempts: 0 },
      },
    })
    try {
      const ctx = makePublicCtx({ db })
      await expect(
        call(commentsRouter.replyComment, { ...makeValidReplyInput(), name: 'a'.repeat(101) }, { context: ctx }),
      ).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' })
    } finally {
      setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
      __resetRateLimitsForTests()
    }
  })

  it('throws BAD_REQUEST when link is not an HTTP URL', async () => {
    const ctx = makePublicCtx({ db })
    await expect(
      call(commentsRouter.replyComment, { ...makeValidReplyInput(), link: 'javascript:alert(1)' }, { context: ctx }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' })
  })

  it('throws BAD_REQUEST when name exceeds 100 characters', async () => {
    const ctx = makePublicCtx({ db })
    await expect(
      call(commentsRouter.replyComment, { ...makeValidReplyInput(), name: 'a'.repeat(101) }, { context: ctx }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' })
  })

  it('persists the comment and sets the ownership-token cookie on a valid submission', async () => {
    const pid = await seedPost('reply-target')
    await seedMetricRow('post', pid, 'pub-reply')
    const ctx = makePublicCtx({ db })

    const res = await call(
      commentsRouter.replyComment,
      { ...makeValidReplyInput(), link: 'https://example.test/about' },
      { context: ctx },
    )

    expect(res.comment).toMatchObject({ name: 'Alice', link: 'https://example.test/about' })
    expect(res.comment.isPending).toBe(true)
    const rows = await sqliteOf(db).select().from(comment)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.ownerId).toBe(pid)
    expect(rows[0]?.content).toContain('hello')
    const emails = emailModule
    expect(emails.sendNewComment).toHaveBeenCalledTimes(1)
    expect(ctx.responseHeaders.get('Set-Cookie')).toContain('__comment_tokens=')
  })

  it('restores a pending reply with the ownership cookie issued at submission', async () => {
    const rootUserId = await seedUser({ name: 'Root', email: 'root@example.com' })
    const pid = await seedPost('reply-refresh')
    await seedMetricRow('post', pid, 'pub-reply')
    const rootId = await seedComment({ userId: rootUserId, ownerId: pid, content: 'root', isPending: false })
    const ctx = makePublicCtx({ db })

    const created = await call(
      commentsRouter.replyComment,
      { ...makeValidReplyInput(), name: 'Guest', email: 'guest@example.com', rid: rootId },
      { context: ctx },
    )
    expect(created.comment.isPending).toBe(true)
    const cookie = ctx.responseHeaders.get('Set-Cookie')?.split(';', 1)[0]
    expect(cookie).toContain('__comment_tokens=')

    const restored = await call(
      commentsTokenRouter.myComments,
      { page_key: 'pub-reply' },
      { context: makePublicCtxWithCookie(cookie!) },
    )
    expect(restored.comments.map((item) => item.id)).toContain(created.comment.id)

    const anonymous = await call(
      commentsRouter.loadComments,
      { page_key: 'pub-reply', offset: 0 },
      { context: makePublicCtx({ db }) },
    )
    expect(anonymous.comments.map((item) => item.id)).not.toContain(created.comment.id)
  })
})

describe('commentsRouter.getRaw', () => {
  it('throws BAD_REQUEST when rid is not numeric', async () => {
    const ctx = makePublicCtx({ db })
    await expect(call(commentsRouter.getRaw, { rid: 'not-a-number' }, { context: ctx })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    })
  })

  it('returns the body and refreshes the comment-token cookie on a valid token', async () => {
    const uid = await seedUser({ name: 'Alice', email: 'alice@example.com' })
    const pid = await seedPost('raw-target')
    const id = await seedComment({ userId: uid, ownerId: pid, body: validBody })
    const token = await issueCommentToken(db, id, uid, 'pk-1', 60)
    const cookie = serializeCommentTokensCookie({ 'pk-1': [{ token, expiresAt: Date.now() + 60_000 }] })
    const ctx = makePublicCtxWithCookie(cookie)

    const res = await call(commentsRouter.getRaw, { rid: String(id) }, { context: ctx })

    expect(res.body).toEqual(validBody)
    expect(ctx.responseHeaders.get('Set-Cookie')).toContain('__comment_tokens=')
  })

  it('answers a legacy serialized state as exported markdown', async () => {
    const uid = await seedUser({ name: 'Alice', email: 'alice@example.com' })
    const pid = await seedPost('raw-legacy')
    const legacyBody = JSON.stringify({
      root: {
        type: 'root',
        version: 1,
        direction: 'ltr',
        format: '',
        indent: 0,
        children: [
          {
            type: 'paragraph',
            version: 1,
            direction: 'ltr',
            format: '',
            indent: 0,
            textFormat: 0,
            textStyle: '',
            children: [
              { type: 'extended-text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text: 'legacy' },
            ],
          },
        ],
      },
    })
    const id = await seedComment({ userId: uid, ownerId: pid, body: legacyBody })
    const token = await issueCommentToken(db, id, uid, 'pk-1', 60)
    const cookie = serializeCommentTokensCookie({ 'pk-1': [{ token, expiresAt: Date.now() + 60_000 }] })
    const ctx = makePublicCtxWithCookie(cookie)

    const res = await call(commentsRouter.getRaw, { rid: String(id) }, { context: ctx })

    expect(res.body).toBe('legacy')
  })

  it('throws FORBIDDEN without refreshing the cookie when no token matches', async () => {
    const uid = await seedUser({ name: 'Alice', email: 'alice@example.com' })
    const pid = await seedPost('raw-forbidden')
    const id = await seedComment({ userId: uid, ownerId: pid, body: validBody })
    const ctx = makePublicCtx({ db })

    await expect(call(commentsRouter.getRaw, { rid: String(id) }, { context: ctx })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    expect(ctx.responseHeaders.get('Set-Cookie')).toBeNull()
  })
})

describe('commentsRouter.edit', () => {
  it('rate-limits before oRPC validates the markdown body (limiter ordered ahead of .input)', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      rateLimit: {
        ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!,
        resource: { windowSeconds: 60, maxAttempts: 0 },
      },
    })
    try {
      const ctx = makePublicCtx({ db })
      await expect(
        call(commentsRouter.edit, { rid: 'not-a-number', body: makeCommentBody('') }, { context: ctx }),
      ).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' })
    } finally {
      setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
      __resetRateLimitsForTests()
    }
  })

  it('throws BAD_REQUEST when rid is not numeric', async () => {
    const ctx = makePublicCtx({ db })
    await expect(
      call(commentsRouter.edit, { rid: 'not-a-number', body: makeCommentBody('edited') }, { context: ctx }),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    })
  })

  it('throws FORBIDDEN when the commenter holds no token for the comment', async () => {
    const uid = await seedUser({ name: 'Alice', email: 'alice@example.com' })
    const pid = await seedPost('no-token-target')
    const id = await seedComment({ userId: uid, ownerId: pid, body: validBody })

    await expect(
      call(
        commentsRouter.edit,
        { rid: String(id), body: makeCommentBody('hijacked') },
        { context: makePublicCtx({ db }) },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    const awaited1 = await readComment(id)
    expect(awaited1?.content).toBe('hello')
  })

  it('rejects a token scoped to another comment (no cross-comment rewrite)', async () => {
    const uid = await seedUser({ name: 'Alice', email: 'alice@example.com' })
    const pid = await seedPost('cross-token-target')
    const owned = await seedComment({ userId: uid, ownerId: pid, body: validBody })
    const other = await seedComment({ userId: uid, ownerId: pid, body: validBody })
    const ctx = await makeTokenCtx(owned, uid)

    await expect(
      call(commentsRouter.edit, { rid: String(other), body: makeCommentBody('hijacked') }, { context: ctx }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    const awaited2 = await readComment(other)
    expect(awaited2?.content).toBe('hello')
  })

  it('keeps an approved comment approved when the token edit lands inside the grace window', async () => {
    const uid = await seedUser({ name: 'Alice', email: 'alice@example.com' })
    const pid = await seedPost('grace-edit')
    const id = await seedComment({
      userId: uid,
      ownerId: pid,
      body: validBody,
      content: 'hello',
      isPending: false,
      createdAt: new Date(Date.now() - 5 * 60 * 1000),
    })
    const ctx = await makeTokenCtx(id, uid)

    const res = await call(
      commentsRouter.edit,
      { rid: String(id), body: makeCommentBody('edited in grace') },
      { context: ctx },
    )

    expect(res.comment.isPending).toBe(false)
    const row = await readComment(id)
    expect(row?.isPending).toBe(false)
    expect(row?.content).toContain('edited in grace')
    expect(ctx.responseHeaders.get('Set-Cookie')).toContain('__comment_tokens=')
  })

  it('re-queues an approved comment when the token edit lands outside the grace window', async () => {
    const uid = await seedUser({ name: 'Alice', email: 'alice@example.com' })
    const pid = await seedPost('re-pend-edit')
    await seedMetricRow('post', pid, 'pk-edit')
    const id = await seedComment({
      userId: uid,
      ownerId: pid,
      body: validBody,
      content: 'hello',
      isPending: false,
      createdAt: new Date(Date.now() - 60 * 60 * 1000),
    })
    const ctx = await makeTokenCtx(id, uid)

    const res = await call(
      commentsRouter.edit,
      { rid: String(id), body: makeCommentBody('spam link later') },
      { context: ctx },
    )

    expect(res.comment.isPending).toBe(true)
    const row = await readComment(id)
    expect(row?.isPending).toBe(true)
    expect(row?.content).toContain('spam link later')

    const beforeApproval = await call(
      commentsRouter.loadComments,
      { page_key: 'pk-edit', offset: 0 },
      { context: makePublicCtx({ db }) },
    )
    expect(beforeApproval.comments).toHaveLength(0)

    await approveCommentById(db, id)
    const afterApproval = await call(
      commentsRouter.loadComments,
      { page_key: 'pk-edit', offset: 0 },
      { context: makePublicCtx({ db }) },
    )
    expect(afterApproval.comments).toHaveLength(1)
    expect(afterApproval.comments[0]?.isPending).toBe(false)
  })

  it('refuses a token edit once the author requested deletion', async () => {
    const uid = await seedUser({ name: 'Alice', email: 'alice@example.com' })
    const pid = await seedPost('delete-requested-edit')
    const id = await seedComment({
      userId: uid,
      ownerId: pid,
      body: validBody,
      content: 'hello',
      deleteRequestedAt: new Date(),
      deleteRequestedBy: uid,
    })
    const ctx = await makeTokenCtx(id, uid)

    await expect(
      call(commentsRouter.edit, { rid: String(id), body: makeCommentBody('edited') }, { context: ctx }),
    ).rejects.toMatchObject({ code: 'CONFLICT', message: '已申请删除，无法编辑。' })

    const awaited3 = await readComment(id)
    expect(awaited3?.content).toBe('hello')
  })

  it('refuses a token edit once an approved reply exists', async () => {
    const uid = await seedUser({ name: 'Alice', email: 'alice@example.com' })
    const pid = await seedPost('replied-edit')
    const id = await seedComment({ userId: uid, ownerId: pid, body: validBody, content: 'hello' })
    await seedComment({ userId: uid, ownerId: pid, body: validBody, rid: id, rootId: id, isPending: false })
    const ctx = await makeTokenCtx(id, uid)

    await expect(
      call(commentsRouter.edit, { rid: String(id), body: makeCommentBody('edited') }, { context: ctx }),
    ).rejects.toMatchObject({ code: 'CONFLICT', message: '已有回复，无法再编辑。' })

    const awaited4 = await readComment(id)
    expect(awaited4?.content).toBe('hello')
  })
})

describe('commentsRouter.preview', () => {
  it('renders the markdown body to the same content a reply would store', async () => {
    const ctx = makePublicCtx({ db })
    const res = await call(commentsRouter.preview, { body: '**hello** preview' }, { context: ctx })
    expect(res.content).toBe('<p><strong>hello</strong> preview</p>')
  })

  it('applies the write gates — a blank body answers the empty error', async () => {
    const ctx = makePublicCtx({ db })
    await expect(call(commentsRouter.preview, { body: '' }, { context: ctx })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      data: { descriptor: { messageKey: 'comments.error.empty' } },
    })
  })

  it('applies the write gates — more than three links answers the link error', async () => {
    const ctx = makePublicCtx({ db })
    await expect(
      call(
        commentsRouter.preview,
        { body: 'https://a.example https://b.example https://c.example https://d.example' },
        { context: ctx },
      ),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      data: { descriptor: { messageKey: 'comments.error.tooManyLinks' } },
    })
  })

  it('is not blocked by an exhausted comment-post bucket', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      rateLimit: {
        ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!,
        comment: { windowSeconds: 60, maxAttempts: 0 },
      },
    })
    try {
      const ctx = makePublicCtx({ db })
      await expect(call(commentsRouter.replyComment, makeValidReplyInput(), { context: ctx })).rejects.toMatchObject({
        code: 'TOO_MANY_REQUESTS',
      })
      const res = await call(commentsRouter.preview, { body: '**still** allowed' }, { context: ctx })
      expect(res.content).toBe('<p><strong>still</strong> allowed</p>')
    } finally {
      setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
      __resetRateLimitsForTests()
    }
  })

  it('is rate limited under its own key while a reply is still accepted', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      rateLimit: {
        ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!,
        resource: { windowSeconds: 60, maxAttempts: 0 },
      },
    })
    try {
      const ctx = makePublicCtx({ db })
      await expect(call(commentsRouter.preview, { body: 'blocked' }, { context: ctx })).rejects.toMatchObject({
        code: 'TOO_MANY_REQUESTS',
      })
      const pid = await seedPost('preview-own-budget')
      await seedMetricRow('post', pid, 'pub-reply')
      const res = await call(commentsRouter.replyComment, makeValidReplyInput(), { context: ctx })
      expect(res.comment).toMatchObject({ name: 'Alice', isPending: true })
    } finally {
      setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
      __resetRateLimitsForTests()
    }
  })

  it('persists nothing and records no audit event', async () => {
    const ctx = makePublicCtx({ db })
    await call(commentsRouter.preview, { body: 'no side effects' }, { context: ctx })

    expect(await sqliteOf(db).select().from(comment)).toHaveLength(0)
    expect(await sqliteOf(db).select().from(auditLog)).toHaveLength(0)
    expect(ctx.responseHeaders.get('Set-Cookie')).toBeNull()
  })
})
