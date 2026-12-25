import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { deleteRuntimeValue, runtimeSingleton } from '@kobato/server/infra/dev-host-state'
import { getSettingsReader } from '@kobato/server/infra/settings-holder'
import { resetBlogSettingsForTests, setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { afterEach, describe, expect, it, vi } from 'vitest'

interface Box {
  count: number
}

const isBox = (value: unknown): value is Box =>
  typeof value === 'object' && value !== null && 'count' in value && typeof value.count === 'number'

describe('Mega-1 runtimeSingleton and unified settings reader', () => {
  afterEach(() => {
    resetBlogSettingsForTests()
  })

  it('shares one singleton object across module re-evaluation (HMR simulation)', async () => {
    deleteRuntimeValue('test.mega1.box')
    const first = runtimeSingleton('test.mega1.box', (): Box => ({ count: 0 }), isBox)
    first.count = 5

    vi.resetModules()
    const { runtimeSingleton: freshRuntimeSingleton } = await import('@kobato/server/infra/dev-host-state')
    const second = freshRuntimeSingleton('test.mega1.box', (): Box => ({ count: 99 }), isBox)
    expect(second).toBe(first)
    expect(second.count).toBe(5)
    deleteRuntimeValue('test.mega1.box')
  })

  it('getSettingsReader reads through the same BLOG_SETTINGS_SNAPSHOT_SLOT that tests write', () => {
    setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
    expect(getSettingsReader().bundle()).toBeTruthy()
    expect(getSettingsReader().locale()).toBe(TEST_BLOG_SETTINGS_BUNDLE.siteIdentity?.locale)
    expect(getSettingsReader().section('rateLimit')).toBeTruthy()
    resetBlogSettingsForTests()
    expect(getSettingsReader().bundle()).toBeNull()
  })
})
