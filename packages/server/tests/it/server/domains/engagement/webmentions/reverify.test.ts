import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { upsertWebmention } from '@kobato/db/sqlite/operations/engagement/webmention'
import { pickWebmentionsDueForReverify } from '@kobato/db/sqlite/operations/engagement/webmention-verification'
import { auditLog } from '@kobato/db/sqlite/schema/config'
import { post } from '@kobato/db/sqlite/schema/post'
import { user } from '@kobato/db/sqlite/schema/user'
import { webmention } from '@kobato/db/sqlite/schema/webmention'
import { flushAuditLog } from '@kobato/server/domains/audit/batcher'
import { runWebmentionReverifyBatch, reverifyWebmention } from '@kobato/server/domains/engagement/webmentions/reverify'
import { adminWebmentionsRouter } from '@kobato/server/http/controllers/admin/webmentions.controller'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDatabaseHandle, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeAuthedCtx } from '@kobato/server/tests/utils/mock-ctx'
import { htmlResponse, installFetch } from '@kobato/test/fetch'
import { call } from '@orpc/server'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const db = getTestDb()
const mockFetch = installFetch()

const SOURCE = 'https://sender.example/mentioning-post'
const TARGET = 'https://example.com/posts/wm-target/'
const linkingHtml = (href: string) =>
  `<html><head><title>Mentioning post</title><meta name="author" content="Jane Doe"></head>` +
  `<body><p>I wrote about <a href="${href}">this post</a>.</p></body></html>`

const DAY_MS = 24 * 60 * 60 * 1000
const dueAt = () => new Date(Date.now() - DAY_MS - 60_000)
const freshAt = () => new Date(Date.now() - 60_000)

async function seedLivePost(slug = 'wm-target'): Promise<number> {
  const rows = await db
    .insert(post)
    .values({ slug, title: 'Mentioned Post', published: true, publishedRevisionId: 1 })
    .returning({ id: post.id })
  return rows[0]!.id
}

async function rowOf(id: number) {
  const rows = await db.select().from(webmention).where(eq(webmention.id, id))
  return rows[0]!
}

async function seedMention(
  overrides: Partial<{
    sourceUrl: string
    status: 'pending' | 'approved' | 'rejected' | 'hidden'
    verificationStatus: 'verified' | 'failed'
    lastVerifiedAt: Date
    lastError: string | null
    verifyFailStreak: number
  }> = {},
): Promise<number> {
  const { row } = await upsertWebmention(db, {
    sourceUrl: SOURCE,
    targetUrl: TARGET,
    status: 'pending',
    type: 'mention',
    targetType: 'post',
    targetOwnerId: 1,
    verificationStatus: 'verified',
    lastVerifiedAt: dueAt(),
    lastError: null,
    verifyFailStreak: 0,
    authorName: 'Jane Doe',
    title: 'Mentioning post',
    summary: null,
    ...overrides,
  })
  return row.id
}

beforeEach(async () => {
  await clearAllTables(db)
  mockFetch.reset()
  globalThis.fetch = unsafeCast<typeof globalThis.fetch>(mockFetch.fetch)
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
})

describe('integration / daily re-verification cycle', () => {
  it('re-verifies a due approved mention, keeping it verified with a fresh waterline', async () => {
    await seedLivePost()
    const id = await seedMention({ status: 'approved' })
    mockFetch.enqueue(SOURCE, htmlResponse(linkingHtml(TARGET), { status: 200 }))

    expect(
      await runWebmentionReverifyBatch(
        db,
        requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()).website,
      ),
    ).toBe(1)

    const row = await rowOf(id)
    expect(row.status).toBe('approved')
    expect(row.verificationStatus).toBe('verified')
    expect(row.verifyFailStreak).toBe(0)
    expect(row.lastError).toBeNull()
    expect(row.lastVerifiedAt!.getTime()).toBeGreaterThan(Date.now() - 60_000)
  })

  it('leaves rows inside the 24h window alone', async () => {
    await seedLivePost()
    await seedMention({ status: 'approved', lastVerifiedAt: freshAt() })

    expect(
      await runWebmentionReverifyBatch(
        db,
        requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()).website,
      ),
    ).toBe(0)
    expect(mockFetch.calls).toHaveLength(0)
  })

  it('records a failed check with the message and bumps the streak', async () => {
    await seedLivePost()
    const id = await seedMention({ status: 'approved' })
    mockFetch.enqueue(SOURCE, new Response('gone', { status: 404 }))

    expect(
      await runWebmentionReverifyBatch(
        db,
        requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()).website,
      ),
    ).toBe(1)

    const row = await rowOf(id)
    expect(row.verificationStatus).toBe('failed')
    expect(row.lastError).toBe('source could not be fetched (HTTP 404)')
    expect(row.verifyFailStreak).toBe(1)
    expect(row.status).toBe('approved')
  })

  it('hides an approved mention on the 7th consecutive daily failure and stops checking it', async () => {
    await seedLivePost()
    const id = await seedMention({ status: 'approved', verifyFailStreak: 6 })
    mockFetch.enqueue(SOURCE, () => {
      throw new Error('simulated timeout')
    })

    expect(
      await runWebmentionReverifyBatch(
        db,
        requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()).website,
      ),
    ).toBe(1)
    const row = await rowOf(id)
    expect(row.status).toBe('hidden')
    expect(row.verificationStatus).toBe('failed')
    expect(row.verifyFailStreak).toBe(7)

    expect(
      await runWebmentionReverifyBatch(
        db,
        requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()).website,
      ),
    ).toBe(0)
    expect(mockFetch.calls).toHaveLength(1)
  })

  it('recovers a pending failed row to verified while staying pending', async () => {
    await seedLivePost()
    const id = await seedMention({
      status: 'pending',
      verificationStatus: 'failed',
      lastError: 'old error',
      verifyFailStreak: 2,
    })
    mockFetch.enqueue(SOURCE, htmlResponse(linkingHtml(TARGET), { status: 200 }))

    expect(
      await runWebmentionReverifyBatch(
        db,
        requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()).website,
      ),
    ).toBe(1)

    const row = await rowOf(id)
    expect(row.status).toBe('pending')
    expect(row.verificationStatus).toBe('verified')
    expect(row.lastError).toBeNull()
    expect(row.verifyFailStreak).toBe(0)
  })

  it('keeps verified pending rows out of the cycle', async () => {
    await seedLivePost()
    await seedMention({ status: 'pending', lastVerifiedAt: dueAt() })

    expect(
      await runWebmentionReverifyBatch(
        db,
        requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()).website,
      ),
    ).toBe(0)
    expect(mockFetch.calls).toHaveLength(0)
  })

  it('hides a pending mention on its 7th consecutive daily failure and stops fetching it', async () => {
    await seedLivePost()
    const id = await seedMention({
      status: 'pending',
      verificationStatus: 'failed',
      lastError: 'old error',
      verifyFailStreak: 6,
    })
    mockFetch.enqueue(SOURCE, () => {
      throw new Error('simulated timeout')
    })

    expect(
      await runWebmentionReverifyBatch(
        db,
        requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()).website,
      ),
    ).toBe(1)

    const row = await rowOf(id)
    expect(row.status).toBe('hidden')
    expect(row.verificationStatus).toBe('failed')
    expect(row.verifyFailStreak).toBe(7)

    expect(
      await runWebmentionReverifyBatch(
        db,
        requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()).website,
      ),
    ).toBe(0)
    expect(mockFetch.calls).toHaveLength(1)
  })

  it('sweeps a legacy pending row already at the threshold to hidden without fetching it', async () => {
    await seedLivePost()
    const id = await seedMention({
      status: 'pending',
      verificationStatus: 'failed',
      lastError: 'old error',
      verifyFailStreak: 7,
    })

    expect(
      await runWebmentionReverifyBatch(
        db,
        requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()).website,
      ),
    ).toBe(0)
    expect(mockFetch.calls).toHaveLength(0)

    const row = await rowOf(id)
    expect(row.status).toBe('hidden')
    expect(row.verifyFailStreak).toBe(7)
  })

  it('counts a vanished target as a permanent failure toward the streak', async () => {
    const id = await seedMention({ status: 'approved' })

    expect(
      await runWebmentionReverifyBatch(
        db,
        requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()).website,
      ),
    ).toBe(1)

    const row = await rowOf(id)
    expect(row.verificationStatus).toBe('failed')
    expect(row.lastError).toBe('target is not a resource on this site')
    expect(row.verifyFailStreak).toBe(1)
    expect(mockFetch.calls).toHaveLength(0)
  })
})

describe('integration / manual re-verification (admin)', () => {
  it('restores a hidden mention on a successful check, resetting the streak', async () => {
    await seedLivePost()
    const id = await seedMention({
      status: 'hidden',
      verificationStatus: 'failed',
      lastError: 'source could not be fetched (HTTP 404)',
      verifyFailStreak: 12,
    })
    mockFetch.enqueue(SOURCE, htmlResponse(linkingHtml(TARGET), { status: 200 }))

    const updated = await reverifyWebmention(
      db,
      id.toString(),
      requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()).website,
    )

    expect(updated.status).toBe('approved')
    expect(updated.verificationStatus).toBe('verified')
    expect(updated.verifyFailStreak).toBe(0)
    expect(updated.lastError).toBeNull()
  })

  it('records the failure and throws when the source still fails', async () => {
    await seedLivePost()
    const waterline = dueAt()
    const id = await seedMention({
      status: 'hidden',
      verificationStatus: 'failed',
      lastError: 'old error',
      verifyFailStreak: 9,
      lastVerifiedAt: waterline,
    })
    mockFetch.enqueue(SOURCE, new Response('gone', { status: 404 }))

    await expect(
      reverifyWebmention(
        db,
        id.toString(),
        requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()).website,
      ),
    ).rejects.toThrow('source could not be fetched (HTTP 404)')

    const row = await rowOf(id)
    expect(row.status).toBe('hidden')
    expect(row.verificationStatus).toBe('failed')
    expect(row.lastError).toBe('source could not be fetched (HTTP 404)')
    expect(row.verifyFailStreak).toBe(9)
    expect(row.lastVerifiedAt!.getTime()).toBe(waterline.getTime())
  })

  it('404s on an unknown id', async () => {
    await expect(
      reverifyWebmention(db, '999999', requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()).website),
    ).rejects.toThrow()
  })

  it('answers an unexpected verification error through the typed descriptor and keeps the raw detail on the row', async () => {
    await seedLivePost()
    const id = await seedMention({ status: 'hidden', verificationStatus: 'failed', lastError: 'old error' })
    const receive = await import('@kobato/server/domains/engagement/webmentions/receive')
    const verifySource = vi
      .spyOn(receive, 'verifyWebmentionSource')
      .mockRejectedValueOnce(new TypeError('unexpected boom'))
    try {
      await expect(
        reverifyWebmention(
          db,
          id.toString(),
          requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()).website,
        ),
      ).rejects.toMatchObject({
        code: 'BAD_REQUEST',
        descriptor: { messageKey: 'webmentions.error.verifyFailed' },
      })
    } finally {
      verifySource.mockRestore()
    }

    const row = await rowOf(id)
    expect(row.lastError).toBe('unexpected boom')
  })

  it('refuses to re-verify a rejected row (terminal state)', async () => {
    await seedLivePost()
    const id = await seedMention({ status: 'rejected', verificationStatus: 'failed', lastError: 'spam' })

    await expect(
      reverifyWebmention(
        db,
        id.toString(),
        requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()).website,
      ),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      descriptor: { messageKey: 'webmentions.error.rejected' },
    })

    const row = await rowOf(id)
    expect(row.status).toBe('rejected')
    expect(row.verificationStatus).toBe('failed')
    expect(row.lastError).toBe('spam')
    expect(mockFetch.calls).toHaveLength(0)
  })
})

describe('integration / admin reverify procedure (audit + wire)', () => {
  beforeEach(() => {
    initAllBatchers(getTestDatabaseHandle())
  })

  afterEach(async () => {
    await flushAuditLog()
    await resetAllBatchers()
  })

  async function seedAdmin(): Promise<number> {
    const rows = await db
      .insert(user)
      .values({
        name: 'Admin',
        email: `admin-${Date.now()}-${Math.random()}@example.com`,
        password: 'hashed',
        role: 'admin',
      })
      .returning({ id: user.id })
    return rows[0]!.id
  }

  it('reverifies through the router, restores the row, and records the audit event', async () => {
    await seedLivePost()
    const adminId = await seedAdmin()
    const id = await seedMention({
      status: 'hidden',
      verificationStatus: 'failed',
      lastError: 'boom',
      verifyFailStreak: 8,
    })
    mockFetch.enqueue(SOURCE, htmlResponse(linkingHtml(TARGET), { status: 200 }))

    const wire = await call(
      adminWebmentionsRouter.reverify,
      { id: id.toString() },
      { context: makeAuthedCtx({ userId: adminId.toString(), role: 'admin', db }) },
    )

    expect(wire.status).toBe('approved')
    expect(wire.verificationStatus).toBe('verified')
    expect(wire.verifyFailStreak).toBe(0)
    expect(wire.lastError).toBeNull()
    expect(wire.id).toBe(id.toString())

    await flushAuditLog()
    const audits = await db.select().from(auditLog).where(eq(auditLog.action, 'webmention_verified'))
    expect(audits).toHaveLength(1)
    expect(audits[0]!.resourceType).toBe('webmention')
    expect(audits[0]!.resourceId).toBe(id.toString())
  })
})

describe('integration / pickWebmentionsDueForReverify', () => {
  it('picks only cycle rows that crossed the waterline, oldest first', async () => {
    await seedLivePost()
    const oldApproved = await seedMention({
      sourceUrl: `${SOURCE}?a=1`,
      status: 'approved',
      lastVerifiedAt: new Date(Date.now() - 3 * DAY_MS),
    })
    await seedMention({ sourceUrl: `${SOURCE}?a=2`, status: 'approved', lastVerifiedAt: freshAt() })
    const pendingFailed = await seedMention({
      sourceUrl: `${SOURCE}?a=3`,
      status: 'pending',
      verificationStatus: 'failed',
      lastVerifiedAt: dueAt(),
    })
    await seedMention({
      sourceUrl: `${SOURCE}?a=4`,
      status: 'hidden',
      verificationStatus: 'failed',
      lastVerifiedAt: dueAt(),
    })
    await seedMention({ sourceUrl: `${SOURCE}?a=5`, status: 'rejected', lastVerifiedAt: dueAt() })
    await seedMention({
      sourceUrl: `${SOURCE}?a=6`,
      status: 'pending',
      verificationStatus: 'failed',
      verifyFailStreak: 7,
      lastVerifiedAt: dueAt(),
    })

    const picked = await pickWebmentionsDueForReverify(db, new Date(), 10)

    const pickedIds = picked.map((row) => row.id).sort((a, b) => a - b)
    expect(pickedIds).toEqual([oldApproved, pendingFailed].sort((a, b) => a - b))
  })
})
