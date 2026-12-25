import type { CommentAndUser } from '@kobato/server/domains/engagement/comments/types'

import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { post } from '@kobato/db/sqlite/schema/post'
import { sendNewComment } from '@kobato/server/domains/engagement/comments/email'
import { sendTestMail } from '@kobato/server/infra/email/sender'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { assertFormData, assertString, assertRecord } from '@kobato/server/tests/utils/assert'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const db = getTestDb()

interface MailFixture {
  enabled: boolean
  transport: 'mailgun'
  mailgunDomain: string
  mailgunApiKey: string
  sender: string
}

const mailgunConfigured: MailFixture = {
  enabled: true,
  transport: 'mailgun',
  mailgunDomain: 'mg.example.com',
  mailgunApiKey: 'SECRET',
  sender: 'noreply@example.com',
}

function setMail(mail: Partial<MailFixture>) {
  setBlogSettingsBundleForTests({
    ...TEST_BLOG_SETTINGS_BUNDLE,
    mail: { mail: { ...TEST_BLOG_SETTINGS_BUNDLE.mail!.mail, ...mailgunConfigured, ...mail } },
  })
}

async function seedTargetPost(): Promise<number> {
  const rows = await db
    .insert(post)
    .values({ slug: 'hi', title: 'Hi', summary: '', published: true, publishedRevisionId: 1 })
    .returning({ id: post.id })
  return rows[0].id
}

const fetchMock = vi.fn<typeof fetch>()

function htmlText(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#x27;')
}

beforeEach(async () => {
  await clearAllTables(db)
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  vi.unstubAllGlobals()
})

describe('email/sender — internalSend (via sendNewComment)', () => {
  const commentInfo = testFixture<CommentAndUser>({
    id: 7,
    body: 'hello',
    content: '<p>hello</p>',
    isPending: false,
    user: { id: 1, name: 'visitor', email: 'visitor@example.com' },
  })

  it('skips with reason=disabled when the master switch is off', async () => {
    setMail({ enabled: false })
    const ownerId = await seedTargetPost()

    const result = await sendNewComment(
      db,
      commentInfo,
      { type: 'post', ownerId },
      requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()),
    )

    expect(result.ok).toBe(false)
    if (result.ok === false) {
      expect(result.reason).toBe('disabled')
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('skips with reason=unconfigured when API key is empty even if enabled', async () => {
    setMail({ mailgunApiKey: '' })
    const ownerId = await seedTargetPost()

    const result = await sendNewComment(
      db,
      commentInfo,
      { type: 'post', ownerId },
      requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()),
    )

    expect(result.ok).toBe(false)
    if (result.ok === false) {
      expect(result.reason).toBe('unconfigured')
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('POSTs to the Mailgun messages endpoint with basic auth', async () => {
    setMail({})
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }))
    const ownerId = await seedTargetPost()

    const result = await sendNewComment(
      db,
      commentInfo,
      { type: 'post', ownerId },
      requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()),
    )

    expect(result.ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledOnce()
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.mailgun.net/v3/mg.example.com/messages')
    const headers = assertRecord(init?.headers ?? {})
    expect(headers.Authorization).toBe(`Basic ${Buffer.from('api:SECRET').toString('base64')}`)
    const body = assertFormData(init?.body)
    expect(body.get('from')).toBe('noreply@example.com')
    expect(body.get('to')).toBe(TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!.author.email)
  })

  it('reports upstream rejections through reason=upstream with the status code', async () => {
    setMail({})
    fetchMock.mockResolvedValueOnce(new Response('quota exceeded', { status: 429, statusText: 'Too Many Requests' }))
    const ownerId = await seedTargetPost()

    const result = await sendNewComment(
      db,
      commentInfo,
      { type: 'post', ownerId },
      requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()),
    )

    expect(result.ok).toBe(false)
    if (result.ok === false && result.reason === 'upstream') {
      expect(result.status).toBe(429)
      expect(result.message).toContain('429')
      expect(result.message).not.toContain('quota exceeded')
    } else {
      throw new Error(`expected reason=upstream, got ${JSON.stringify(result)}`)
    }
  })

  it('reports network failures through reason=network', async () => {
    setMail({})
    fetchMock.mockRejectedValueOnce(new Error('ECONNREFUSED'))
    const ownerId = await seedTargetPost()

    const result = await sendNewComment(
      db,
      commentInfo,
      { type: 'post', ownerId },
      requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()),
    )

    expect(result.ok).toBe(false)
    if (result.ok === false) {
      expect(result.reason).toBe('network')
      if (result.reason === 'network') {
        expect(result.message).toContain('ECONNREFUSED')
      }
    }
  })
})

describe('comments email — sendNewComment maps onto the admin-notification seam', () => {
  const commentInfo = testFixture<CommentAndUser>({
    id: 7,
    body: 'hello',
    content: '<p>hello</p>',
    isPending: false,
    user: { id: 1, name: 'visitor', email: 'visitor@example.com' },
  })

  function sentBody(): FormData {
    const [, init] = fetchMock.mock.calls[0]
    return assertFormData(init?.body)
  }

  beforeEach(() => {
    setMail({})
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }))
  })

  it('sends the comment card to the author under the shared subject convention', async () => {
    const ownerId = await seedTargetPost()

    await sendNewComment(
      db,
      commentInfo,
      { type: 'post', ownerId },
      requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()),
    )

    const body = sentBody()
    expect(body.get('to')).toBe(TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!.author.email)
    expect(body.get('subject')).toBe(`您的网站【${TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!.title}】有了新评论`)
    const html = assertString(body.get('html'))
    expect(html).toContain('新留言')
    expect(html).toContain('留言文章：')
    expect(html).toContain('>Hi</a>')
    expect(html).toContain('href="https://example.com/posts/hi/"')
    expect(html).toContain('<p>hello</p>')
    expect(html).toContain('href="https://example.com/posts/hi/#user-comment-7"')
    expect(html).not.toContain('该留言需要审核')
  })

  it('sanitizes the saved projection before injecting it into the email', async () => {
    const ownerId = await seedTargetPost()

    await sendNewComment(
      db,
      { ...commentInfo, content: '<p>hi</p><script>alert(1)</script><a href="javascript:alert(2)">x</a>' },
      { type: 'post', ownerId },
      requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()),
    )

    const html = assertString(sentBody().get('html'))
    expect(html).not.toContain('<script')
    expect(html).not.toContain('javascript:')
    expect(html).toContain('<p>hi</p>')
  })

  it('degrades a body with an empty content snapshot to escaped plain text', async () => {
    const ownerId = await seedTargetPost()
    const noSnapshot = testFixture<CommentAndUser>({
      ...commentInfo,
      body: 'plain <b>raw</b> text',
      content: null,
    })

    await sendNewComment(
      db,
      noSnapshot,
      { type: 'post', ownerId },
      requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()),
    )

    const html = assertString(sentBody().get('html'))
    expect(html).toContain('plain &lt;b&gt;raw&lt;/b&gt; text')
    expect(html).not.toContain('<b>raw</b>')
  })

  it('adds the approval note for pending comments', async () => {
    const ownerId = await seedTargetPost()

    await sendNewComment(
      db,
      { ...commentInfo, isPending: true },
      { type: 'post', ownerId },
      requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()),
    )

    expect(sentBody().get('html')).toContain('该留言需要审核')
  })
})

describe('email/sender — sendTestMail', () => {
  it('bypasses the enabled toggle so editors can verify before going live', async () => {
    setMail({ enabled: false })
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }))

    const result = await sendTestMail('me@example.com')

    expect(result.ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledOnce()
    const [, init] = fetchMock.mock.calls[0]
    const body = assertFormData(init?.body)
    expect(body.get('to')).toBe('me@example.com')
    expect(body.get('subject')).toContain(TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!.title)
  })

  it('still refuses to send when the configuration is incomplete', async () => {
    setMail({ mailgunApiKey: '' })

    const result = await sendTestMail('me@example.com')

    expect(result.ok).toBe(false)
    if (result.ok === false) {
      expect(result.reason).toBe('unconfigured')
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('surfaces upstream errors with the original status', async () => {
    setMail({})
    fetchMock.mockResolvedValueOnce(new Response('forbidden', { status: 403, statusText: 'Forbidden' }))

    const result = await sendTestMail('me@example.com')

    expect(result.ok).toBe(false)
    if (result.ok === false && result.reason === 'upstream') {
      expect(result.status).toBe(403)
    } else {
      throw new Error('expected reason=upstream')
    }
  })
})

describe('comments email — site locale at send time', () => {
  const commentInfo = testFixture<CommentAndUser>({
    id: 11,
    body: '',
    content: '<p>hello in english</p>',
    isPending: true,
    user: { id: 1, name: 'visitor', email: 'visitor@example.com' },
  })

  it('renders the English subject, labels, note and CTA for an en-US site', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      siteIdentity: { ...TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!, locale: 'en-US' },
      mail: { mail: { ...TEST_BLOG_SETTINGS_BUNDLE.mail!.mail, ...mailgunConfigured } },
    })
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }))
    const ownerId = await seedTargetPost()
    const title = TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!.title

    const result = await sendNewComment(
      db,
      commentInfo,
      { type: 'post', ownerId },
      requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()),
    )

    expect(result.ok).toBe(true)
    const [, init] = fetchMock.mock.calls[0]
    const body = assertFormData(init?.body)
    const t = createServerTranslator('en-US')
    expect(body.get('subject')).toBe(
      t.format('email.adminNotification.subject', {
        siteTitle: title,
        subject: t.format('email.newComment.subjectSuffix'),
      }),
    )
    const html = assertString(body.get('html'))
    expect(html).toContain(htmlText(t.format('email.newComment.preview', { title: 'Hi' })))
    expect(html).toContain('Post:')
    expect(html).toContain('This comment needs review')
    expect(html).toContain('View comment')
    expect(html).toContain('<p>hello in english</p>')
  })
})
