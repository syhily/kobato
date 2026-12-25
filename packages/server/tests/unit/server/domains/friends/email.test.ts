import type { FriendRow } from '@kobato/db/sqlite/types'

import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { AdminNotificationEmail } from '@kobato/server/infra/email/templates/AdminNotificationEmail'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { assertRecord } from '@kobato/server/tests/utils/assert'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { afterAll, describe, expect, it, vi } from 'vitest'

const sendAdminNotification = vi
  .spyOn(await import('@kobato/server/infra/email/admin-notification'), 'sendAdminNotification')
  .mockImplementation(async () => ({ ok: true }))
const { sendNewFriendApplication } = await import('@kobato/server/domains/friends/email')

afterAll(() => {
  sendAdminNotification.mockRestore()
})

const friend = testFixture<FriendRow>({
  website: '小鱼的博客',
  homepage: 'https://blog.example.com',
  description: '记录前端与生活',
  rssUrl: 'https://blog.example.com/feed.xml',
})

function lastCall(): { subject: string; props: Record<string, unknown> } {
  const calls = sendAdminNotification.mock.calls
  const [{ subject, element }] = calls[calls.length - 1]
  return { subject, props: assertRecord(element.props) }
}

describe('friends/email — sendNewFriendApplication', () => {
  it('maps the application onto the admin-notification layout', async () => {
    const result = await sendNewFriendApplication(
      friend,
      requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()),
    )

    expect(result).toEqual({ ok: true })
    const { subject, props } = lastCall()
    expect(subject).toBe('收到了新的友链申请')
    expect(props.title).toBe('新友链申请')
    expect(props.preview).toBe('「小鱼的博客」申请交换友链')
    expect(props.contextLine).toBeUndefined()
    expect(props.mutedNote).toBe('该申请等待审核，通过后才会在公共页面展示')
    expect(props.rows).toEqual([
      { label: '站名：', value: '小鱼的博客' },
      { label: '主页：', value: 'https://blog.example.com' },
      { label: '简介：', value: '记录前端与生活' },
      { label: 'RSS：', value: 'https://blog.example.com/feed.xml' },
    ])
    expect(props.cta).toEqual({ label: '前往审核', href: 'https://example.com/admin/taxonomy/friends' })
  })

  it('renders through AdminNotificationEmail', async () => {
    await sendNewFriendApplication(friend, requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()))

    const calls = sendAdminNotification.mock.calls
    expect(calls[calls.length - 1][0].element.type).toBe(AdminNotificationEmail)
  })

  it('drops the optional rows when description and rssUrl are absent', async () => {
    await sendNewFriendApplication(
      { ...friend, description: null, rssUrl: null },
      requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()),
    )

    const { props } = lastCall()
    expect(props.rows).toEqual([
      { label: '站名：', value: '小鱼的博客' },
      { label: '主页：', value: 'https://blog.example.com' },
    ])
  })
})

describe('friends/email — site locale at send time', () => {
  it('renders the English mapping when the site locale is en-US', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      siteIdentity: { ...TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!, locale: 'en-US' },
    })
    try {
      await sendNewFriendApplication(friend, requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()))

      const { subject, props } = lastCall()
      expect(subject).toBe('New friend-link application')
      expect(props.title).toBe('New friend-link application')
      expect(props.preview).toBe('"小鱼的博客" applied for a friend link')
      expect(props.mutedNote).toBe('The application is awaiting review; it appears publicly only after approval')
      expect(props.rows).toEqual([
        { label: 'Site:', value: '小鱼的博客' },
        { label: 'Homepage:', value: 'https://blog.example.com' },
        { label: 'Description:', value: '记录前端与生活' },
        { label: 'RSS:', value: 'https://blog.example.com/feed.xml' },
      ])
      expect(props.cta).toEqual({ label: 'Review it', href: 'https://example.com/admin/taxonomy/friends' })
    } finally {
      setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
    }
  })
})
