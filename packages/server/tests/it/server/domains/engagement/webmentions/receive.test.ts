import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { post } from '@kobato/db/sqlite/schema/post'
import { webmention } from '@kobato/db/sqlite/schema/webmention'
import { receiveWebmention } from '@kobato/server/domains/engagement/webmentions/receive'
import { setDnsLookupOverride } from '@kobato/server/infra/safe-fetch'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { htmlResponse, installFetch } from '@kobato/test/fetch'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
const dnsSeam = async () => [{ address: '203.0.113.10', family: 4 }]
setDnsLookupOverride(dnsSeam)

const sendNewWebmention = vi
  .spyOn(await import('@kobato/server/domains/engagement/webmentions/email'), 'sendNewWebmention')
  .mockImplementation(async () => ({ ok: true }))

const db = getTestDb()
const mockFetch = installFetch()

const TARGET = 'https://example.com/posts/wm-target'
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

function enqueueSource(source: string) {
  mockFetch.enqueue(source, htmlResponse(linkingHtml(TARGET), { status: 200 }))
}

async function receive(source: string) {
  return receiveWebmention(
    db,
    { source, target: TARGET },
    requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()).website,
    getBlogSettingsBundleSync(),
  )
}

beforeEach(async () => {
  await clearAllTables(db)
  mockFetch.reset()
  globalThis.fetch = testFixture<typeof globalThis.fetch>(mockFetch.fetch)
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  vi.mocked(sendNewWebmention).mockClear()
})

describe('integration / receiveWebmention — source key convergence', () => {
  it('folds fragment / trailing-slash / default-port source variants into one row', async () => {
    await seedLivePost('wm-target')
    for (const source of [
      'https://sender.example/post',
      'https://sender.example/post#comments',
      'https://sender.example/post/',
      'https://sender.example:443/post',
    ]) {
      enqueueSource(source)
      const res = await receive(source)
      expect(res.row.sourceUrl).toBe('https://sender.example/post')
    }
    expect(await db.select().from(webmention)).toHaveLength(1)
    expect(vi.mocked(sendNewWebmention)).toHaveBeenCalledTimes(1)
  })

  it('keeps scheme and query differences as distinct rows', async () => {
    await seedLivePost('wm-target')
    enqueueSource('https://sender.example/post')
    await receive('https://sender.example/post')
    enqueueSource('http://sender.example/post')
    await receive('http://sender.example/post')
    enqueueSource('https://sender.example/post?utm_source=x')
    await receive('https://sender.example/post?utm_source=x')

    const rows = await db.select().from(webmention)
    expect(rows).toHaveLength(3)
    expect(vi.mocked(sendNewWebmention)).toHaveBeenCalledTimes(3)
  })
})

describe('integration / receiveWebmention — response type classification', () => {
  it('stores the mf2 marker type detected on the source anchor', async () => {
    await seedLivePost('wm-target')
    const cases: Array<[marker: string, expected: string]> = [
      ['u-in-reply-to', 'reply'],
      ['u-like-of', 'like'],
      ['u-repost-of', 'repost'],
    ]
    for (const [marker, expected] of cases) {
      const source = `https://sender.example/${expected}`
      mockFetch.enqueue(
        source,
        htmlResponse(`<html><body><a class="${marker}" href="${TARGET}">response</a></body></html>`, {
          status: 200,
        }),
      )
      const res = await receive(source)
      expect(res.row.type).toBe(expected)
    }
  })

  it('defaults to mention without markers, and refreshes the type on a re-mention', async () => {
    await seedLivePost('wm-target')
    enqueueSource('https://sender.example/post')
    const first = await receive('https://sender.example/post')
    expect(first.row.type).toBe('mention')

    mockFetch.enqueue(
      'https://sender.example/post',
      htmlResponse(`<html><body><a class="u-in-reply-to" href="${TARGET}">reply</a></body></html>`, {
        status: 200,
      }),
    )
    const second = await receive('https://sender.example/post')
    expect(second.row.id).toBe(first.row.id)
    expect(second.row.type).toBe('reply')
    expect(await db.select().from(webmention)).toHaveLength(1)
  })
})

describe('integration / receiveWebmention — notification rules', () => {
  it('notifies again with the updated flag when an approved mention demotes', async () => {
    await seedLivePost('wm-target')
    enqueueSource('https://sender.example/post')
    const first = await receive('https://sender.example/post')
    expect(first.outcome).toBe('inserted')

    const { setWebmentionStatus } = await import('@kobato/db/sqlite/operations/engagement/webmention')
    await setWebmentionStatus(db, first.row.id, 'approved')

    enqueueSource('https://sender.example/post')
    const second = await receive('https://sender.example/post')
    expect(second.outcome).toBe('demoted')

    const rows = await db.select().from(webmention)
    expect(rows).toHaveLength(1)
    expect(rows[0].status).toBe('pending')

    const calls = vi.mocked(sendNewWebmention).mock.calls
    expect(calls).toHaveLength(2)
    expect(calls[0][3]).toEqual({ updated: false })
    expect(calls[1][3]).toEqual({ updated: true })
  })

  it('stays silent when a rejected mention is re-sent', async () => {
    await seedLivePost('wm-target')
    enqueueSource('https://sender.example/post')
    const first = await receive('https://sender.example/post')
    const { setWebmentionStatus } = await import('@kobato/db/sqlite/operations/engagement/webmention')
    await setWebmentionStatus(db, first.row.id, 'rejected')

    enqueueSource('https://sender.example/post')
    const second = await receive('https://sender.example/post')
    expect(second.outcome).toBe('updated')

    const rows = await db.select().from(webmention)
    expect(rows).toHaveLength(1)
    expect(rows[0].status).toBe('rejected')
    expect(vi.mocked(sendNewWebmention)).toHaveBeenCalledTimes(1)
  })
})

afterAll(() => {
  sendNewWebmention.mockRestore()
})
