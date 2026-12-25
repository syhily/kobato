import type { WebmentionRow } from '@kobato/db/sqlite/types'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { requireEmailEnv } from '@kobato/server/infra/email/env'
import { AdminNotificationEmail } from '@kobato/server/infra/email/templates/AdminNotificationEmail'
import { requireBlogSettingsBundle } from '@kobato/server/infra/settings-holder'
import { assertRecord } from '@kobato/server/tests/utils/assert'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const notifySpy = vi.fn<typeof import('@kobato/server/infra/email/admin-notification').sendAdminNotification>(
  async () => ({ ok: true }),
)
beforeEach(() => {
  notifySpy.mockClear()
})

const { sendNewWebmention } = await import('@kobato/server/domains/engagement/webmentions/email')

const mention = testFixture<WebmentionRow>({
  sourceUrl: 'https://sender.example/mentioning-post',
  title: '提及了你的文章',
  authorName: 'Jane Doe',
  summary: '一段摘要。',
})

const target = { title: '目标文章标题', canonicalUrl: 'https://example.com/posts/target/' }

function lastCall(): { subject: string; props: Record<string, unknown> } {
  const calls = notifySpy.mock.calls
  const [{ subject, element }] = calls[calls.length - 1]
  return { subject, props: assertRecord(element.props) }
}

describe('webmentions/email — sendNewWebmention', () => {
  it('maps the mention onto the admin-notification layout', async () => {
    const result = await sendNewWebmention(mention, target, requireEmailEnv(requireBlogSettingsBundle()), {
      notify: notifySpy,
    })

    expect(result).toEqual({ ok: true })
    const { subject, props } = lastCall()
    expect(subject).toBe('收到了新的 Webmention')
    expect(props.title).toBe('新 Webmention')
    expect(props.preview).toBe('《目标文章标题》收到一条新的 Webmention')
    expect(props.contextLine).toEqual({
      label: '目标文章：',
      link: { text: '目标文章标题', href: 'https://example.com/posts/target/' },
    })
    expect(props.mutedNote).toBe('该提及已通过来源校验，等待审核')
    expect(props.rows).toEqual([
      { label: '来源：', value: '提及了你的文章' },
      { label: '作者：', value: 'Jane Doe' },
      { value: '一段摘要。' },
    ])
    expect(props.cta).toEqual({ label: '查看来源', href: 'https://sender.example/mentioning-post' })
  })

  it('renders through AdminNotificationEmail', async () => {
    await sendNewWebmention(mention, target, requireEmailEnv(requireBlogSettingsBundle()), { notify: notifySpy })

    const calls = notifySpy.mock.calls
    expect(calls[calls.length - 1][0].element.type).toBe(AdminNotificationEmail)
  })

  it('falls back to the source URL and drops the optional rows', async () => {
    await sendNewWebmention(
      { ...mention, title: null, authorName: null, summary: null },
      target,
      requireEmailEnv(requireBlogSettingsBundle()),
      { notify: notifySpy },
    )

    const { props } = lastCall()
    expect(props.rows).toEqual([{ label: '来源：', value: 'https://sender.example/mentioning-post' }])
  })

  it('marks the copy as an update re-review when `updated` is set', async () => {
    await sendNewWebmention(mention, target, requireEmailEnv(requireBlogSettingsBundle()), {
      updated: true,
      notify: notifySpy,
    })

    const { subject, props } = lastCall()
    expect(subject).toBe('Webmention 内容已更新，等待重新审核')
    expect(props.title).toBe('Webmention 已更新')
    expect(props.preview).toBe('《目标文章标题》的一条 Webmention 内容已更新')
    expect(props.mutedNote).toBe('该提及的内容已更新，已通过来源校验，等待重新审核')
  })
})

describe('webmentions/email — site locale at send time', () => {
  it('renders the English mapping (new and updated) when the site locale is en-US', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      siteIdentity: { ...TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!, locale: 'en-US' },
    })
    try {
      await sendNewWebmention(mention, target, requireEmailEnv(requireBlogSettingsBundle()), { notify: notifySpy })
      const fresh = lastCall()
      expect(fresh.subject).toBe('New Webmention received')
      expect(fresh.props.title).toBe('New Webmention')
      expect(fresh.props.preview).toBe('"目标文章标题" received a new Webmention')
      expect(fresh.props.contextLine).toEqual({
        label: 'Target post:',
        link: { text: '目标文章标题', href: 'https://example.com/posts/target/' },
      })
      expect(fresh.props.mutedNote).toBe('The mention passed source verification and is awaiting review')
      expect(fresh.props.rows).toEqual([
        { label: 'Source:', value: '提及了你的文章' },
        { label: 'Author:', value: 'Jane Doe' },
        { value: '一段摘要。' },
      ])
      expect(fresh.props.cta).toEqual({ label: 'View source', href: 'https://sender.example/mentioning-post' })

      await sendNewWebmention(mention, target, requireEmailEnv(requireBlogSettingsBundle()), {
        updated: true,
        notify: notifySpy,
      })
      const updated = lastCall()
      expect(updated.subject).toBe('Webmention content updated; awaiting re-review')
      expect(updated.props.title).toBe('Webmention updated')
      expect(updated.props.mutedNote).toBe(
        'The mention was updated and already passed source verification; it is awaiting re-review',
      )
    } finally {
      setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
    }
  })
})
