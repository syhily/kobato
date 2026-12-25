import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import {
  listWebmentionInbox,
  markWebmentionInboxRetry,
  upsertWebmentionInbox,
} from '@kobato/db/sqlite/operations/engagement/webmention-inbox'
import { post } from '@kobato/db/sqlite/schema/post'
import { webmention, webmentionInbox } from '@kobato/db/sqlite/schema/webmention'
import { processWebmentionInboxRow, runWebmentionInboxBatch } from '@kobato/server/domains/engagement/webmentions/inbox'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { htmlResponse, installFetch } from '@kobato/test/fetch'
import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
const sendNewWebmention = vi.fn<typeof import('@kobato/server/domains/engagement/webmentions/email').sendNewWebmention>(
  async () => ({ ok: true }),
)

const db = getTestDb()
const mockFetch = installFetch()

const SOURCE = 'https://sender.example/blog/mentioning-post'
const TARGET = 'https://example.com/posts/wm-target/'
const linkingHtml = (href: string) =>
  `<html><head><title>Mentioning post</title><meta name="author" content="Jane Doe"></head>` +
  `<body><p>I wrote about <a href="${href}">this post</a>.</p></body></html>`

async function seedLivePost(slug: string): Promise<number> {
  const rows = await db
    .insert(post)
    .values({ slug, title: 'Mentioned Post', published: true, publishedRevisionId: 1 })
    .returning({ id: post.id })
  return rows[0].id
}

async function enqueue(source = SOURCE, target = TARGET): Promise<void> {
  await upsertWebmentionInbox(db, { sourceUrl: source, targetUrl: target })
}

beforeEach(async () => {
  await clearAllTables(db)
  mockFetch.reset()
  globalThis.fetch = testFixture<typeof globalThis.fetch>(mockFetch.fetch)
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  sendNewWebmention.mockClear()
})

describe('integration / upsertWebmentionInbox (queue dedup)', () => {
  it('folds a repeat POST into the queued row WITHOUT resetting its retry bookkeeping', async () => {
    await enqueue()
    const [first] = await listWebmentionInbox(db)
    const retryAt = new Date(Date.now() + 60_000)
    await markWebmentionInboxRetry(db, first.id, 2, retryAt, 'boom')

    await enqueue()

    const rows = await listWebmentionInbox(db)
    expect(rows).toHaveLength(1)
    expect(rows[0].id).toBe(first.id)
    expect(rows[0].attempts).toBe(2)
    expect(rows[0].nextRetryAt?.getTime()).toBe(retryAt.getTime())
    expect(rows[0].lastError).toBe('boom')
  })
})

describe('integration / webmention inbox worker', () => {
  it('verifies a queued pair, lands the mention pending, and deletes the queue row', async () => {
    await seedLivePost('wm-target')
    await enqueue()
    mockFetch.enqueue(SOURCE, htmlResponse(linkingHtml('https://example.com/posts/wm-target'), { status: 200 }))

    expect(await runWebmentionInboxBatch(db, getBlogSettingsBundleSync(), { sendNewWebmention })).toBe(1)

    expect(await listWebmentionInbox(db)).toHaveLength(0)
    const rows = await db.select().from(webmention)
    expect(rows).toHaveLength(1)
    expect(rows[0].status).toBe('pending')
    expect(rows[0].type).toBe('mention')
    expect(rows[0].verificationStatus).toBe('verified')
    expect(rows[0].verifyFailStreak).toBe(0)
    expect(rows[0].sourceUrl).toBe(SOURCE)
    expect(sendNewWebmention).toHaveBeenCalledTimes(1)
  })

  it('records a failed pending row when the source does not link to the target (terminal)', async () => {
    await seedLivePost('wm-target')
    await enqueue()
    mockFetch.enqueue(SOURCE, htmlResponse('<html><body><p>No link at all.</p></body></html>', { status: 200 }))

    await runWebmentionInboxBatch(db, getBlogSettingsBundleSync(), { sendNewWebmention })

    expect(await listWebmentionInbox(db)).toHaveLength(0)
    const rows = await db.select().from(webmention)
    expect(rows).toHaveLength(1)
    expect(rows[0].status).toBe('pending')
    expect(rows[0].verificationStatus).toBe('failed')
    expect(rows[0].lastError).toBe('source does not link to target')
    expect(sendNewWebmention).not.toHaveBeenCalled()
  })

  it('rejects a source served with a non-HTML content type instead of parsing it', async () => {
    await seedLivePost('wm-target')
    await enqueue()
    mockFetch.enqueue(
      SOURCE,
      new Response(linkingHtml(TARGET), { status: 200, headers: { 'content-type': 'application/json' } }),
    )

    await runWebmentionInboxBatch(db, getBlogSettingsBundleSync(), { sendNewWebmention })

    expect(await listWebmentionInbox(db)).toHaveLength(0)
    const rows = await db.select().from(webmention)
    expect(rows).toHaveLength(1)
    expect(rows[0].verificationStatus).toBe('failed')
    expect(rows[0].lastError).toBe('source document is not HTML')
    expect(sendNewWebmention).not.toHaveBeenCalled()
  })

  it('records the blocked-host failure without fetching it', async () => {
    await seedLivePost('wm-target')
    await enqueue('http://127.0.0.1/x')

    await runWebmentionInboxBatch(db, getBlogSettingsBundleSync(), { sendNewWebmention })

    expect(mockFetch.calls).toHaveLength(0)
    expect(await listWebmentionInbox(db)).toHaveLength(0)
    const rows = await db.select().from(webmention)
    expect(rows).toHaveLength(1)
    expect(rows[0].verificationStatus).toBe('failed')
    expect(rows[0].lastError).toBe('source URL points at a blocked host')
  })

  it('drops the row when the target vanished between enqueue and processing', async () => {
    await enqueue(SOURCE, 'https://example.com/posts/ghost/')

    await runWebmentionInboxBatch(db, getBlogSettingsBundleSync(), { sendNewWebmention })

    expect(mockFetch.calls).toHaveLength(0)
    expect(await listWebmentionInbox(db)).toHaveLength(0)
    expect(await db.select().from(webmention)).toHaveLength(0)
  })

  it('records the failure on a permanent HTTP refusal (4xx), no retry', async () => {
    await seedLivePost('wm-target')
    await enqueue()
    mockFetch.enqueue(SOURCE, new Response('gone', { status: 404 }))

    await runWebmentionInboxBatch(db, getBlogSettingsBundleSync(), { sendNewWebmention })

    const rows = await listWebmentionInbox(db)
    expect(rows).toHaveLength(0)
    const mentions = await db.select().from(webmention)
    expect(mentions).toHaveLength(1)
    expect(mentions[0].verificationStatus).toBe('failed')
    expect(mentions[0].lastError).toBe('source could not be fetched (HTTP 404)')
  })

  it('backs off a transient failure and records the failure once the attempt budget is spent', async () => {
    await seedLivePost('wm-target')
    await enqueue()
    mockFetch.enqueue(SOURCE, () => {
      throw new Error('simulated timeout')
    })

    await runWebmentionInboxBatch(db, getBlogSettingsBundleSync(), { sendNewWebmention })

    let [row] = await listWebmentionInbox(db)
    expect(row).toBeDefined()
    expect(row.attempts).toBe(1)
    expect(row.nextRetryAt!.getTime()).toBeGreaterThan(Date.now())
    expect(row.lastError).toContain('source could not be fetched')

    mockFetch.enqueue(SOURCE, () => {
      throw new Error('simulated timeout')
    })
    await processWebmentionInboxRow(db, row, getBlogSettingsBundleSync(), { sendNewWebmention })
    const awaited1 = await listWebmentionInbox(db)
    row = awaited1[0]
    expect(row.attempts).toBe(2)

    mockFetch.enqueue(SOURCE, () => {
      throw new Error('simulated timeout')
    })
    await processWebmentionInboxRow(db, row, getBlogSettingsBundleSync(), { sendNewWebmention })
    expect(await listWebmentionInbox(db)).toHaveLength(0)
    const mentions = await db.select().from(webmention)
    expect(mentions).toHaveLength(1)
    expect(mentions[0].verificationStatus).toBe('failed')
    expect(mentions[0].lastError).toContain('source could not be fetched')
  })

  it('retries a 5xx and succeeds once the source recovers', async () => {
    await seedLivePost('wm-target')
    await enqueue()
    mockFetch.enqueue(SOURCE, new Response('server error', { status: 500 }))

    await runWebmentionInboxBatch(db, getBlogSettingsBundleSync(), { sendNewWebmention })
    const awaited2 = await listWebmentionInbox(db)
    expect(awaited2[0].attempts).toBe(1)

    await enqueue()
    const [queued] = await listWebmentionInbox(db)
    await db
      .update(webmentionInbox)
      .set({ nextRetryAt: new Date(Date.now() - 1000) })
      .where(eq(webmentionInbox.id, queued.id))
    mockFetch.enqueue(SOURCE, htmlResponse(linkingHtml('https://example.com/posts/wm-target'), { status: 200 }))

    await runWebmentionInboxBatch(db, getBlogSettingsBundleSync(), { sendNewWebmention })
    expect(await listWebmentionInbox(db)).toHaveLength(0)
    expect(await db.select().from(webmention)).toHaveLength(1)
  })

  it('drains the queue without fetching when receiving is switched off', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      webmentions: { webmention: { receiveEnabled: false, displayOnPosts: true } },
    })
    await enqueue()
    await enqueue(SOURCE, 'https://example.com/posts/other/')

    expect(await runWebmentionInboxBatch(db, getBlogSettingsBundleSync(), { sendNewWebmention })).toBe(0)

    expect(mockFetch.calls).toHaveLength(0)
    expect(await listWebmentionInbox(db)).toHaveLength(0)
    expect(await db.select().from(webmention)).toHaveLength(0)
  })
})

afterAll(() => {
  sendNewWebmention.mockClear()
})
