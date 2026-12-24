import { isWebmentionReceiveEnabled, requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { describe, expect, it } from 'vitest'

describe('settings/getters — requireBlogSettingsSection', () => {
  it('reads from an explicit pinned bundle, never the process snapshot', () => {
    const explicit = { ...TEST_BLOG_SETTINGS_BUNDLE, siteIdentity: null }
    expect(() => requireBlogSettingsSection('siteIdentity', explicit)).toThrow(/missing from the snapshot/)
    expect(requireBlogSettingsSection('content', explicit)).toBe(TEST_BLOG_SETTINGS_BUNDLE.content)
    expect(() => requireBlogSettingsSection('content', null)).toThrow(/not been hydrated/)
  })
})

describe('settings/getters — isWebmentionReceiveEnabled', () => {
  it('defaults to ON for every unseeded shape', () => {
    expect(isWebmentionReceiveEnabled(undefined)).toBe(true)
    expect(isWebmentionReceiveEnabled(null)).toBe(true)
    expect(isWebmentionReceiveEnabled({})).toBe(true)
    expect(isWebmentionReceiveEnabled({ webmentions: null })).toBe(true)
    expect(isWebmentionReceiveEnabled({ webmentions: { webmention: {} } })).toBe(true)
  })

  it('reads the explicit switch both ways', () => {
    expect(isWebmentionReceiveEnabled({ webmentions: { webmention: { receiveEnabled: true } } })).toBe(true)
    expect(isWebmentionReceiveEnabled({ webmentions: { webmention: { receiveEnabled: false } } })).toBe(false)
  })
})
