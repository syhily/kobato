import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { captureAppSnapshot } from '@kobato/server/infra/settings-holder'
import { createSettingsStore } from '@kobato/server/infra/settings-store'
import { lazyAppAccessors } from '@kobato/server/tests/utils/lazy-app-accessors'
import { describe, expect, it, vi } from 'vitest'

function countingStore() {
  const base = createSettingsStore(TEST_BLOG_SETTINGS_BUNDLE)
  const snapshot = vi.fn(() => base.snapshot())
  return { store: { ...base, snapshot }, snapshot }
}

describe('lazyAppAccessors', () => {
  it('returns the caller-supplied settings without reading the snapshot slot', () => {
    const { store, snapshot } = countingStore()
    const override = { ...TEST_BLOG_SETTINGS_BUNDLE }
    const accessors = lazyAppAccessors({ settings: override, store })

    expect(accessors.settings).toBe(override)
    expect(snapshot).not.toHaveBeenCalled()
  })

  it('treats an explicit null settings override as a value rather than an absence', () => {
    const { store, snapshot } = countingStore()
    const accessors = lazyAppAccessors({ settings: null, store })

    expect(accessors.settings).toBeNull()
    expect(snapshot).not.toHaveBeenCalled()
  })

  it('delegates to the lazy snapshot only once the getters are read', () => {
    const { store, snapshot } = countingStore()
    const accessors = lazyAppAccessors({ store })

    expect(snapshot).not.toHaveBeenCalled()

    expect(accessors.settings).toEqual(TEST_BLOG_SETTINGS_BUNDLE)
    expect(snapshot).toHaveBeenCalledTimes(1)
    const locale = accessors.localization.locale
    expect(locale).toBe(store.bundle()?.siteIdentity?.locale)
    expect(snapshot).toHaveBeenCalledTimes(1)
  })

  it('nulls timeFormat and falls back to captured revision and revisions under a localization override', () => {
    const captured = captureAppSnapshot().localization
    expect(captured.timeFormat).toBe('yyyy-MM-dd')

    const accessors = lazyAppAccessors({
      localization: { locale: 'zh-TW', timeZone: 'Asia/Taipei' },
    })
    const localization = accessors.localization

    expect(localization.locale).toBe('zh-TW')
    expect(localization.timeZone).toBe('Asia/Taipei')
    expect(localization.timeFormat).toBeNull()
    expect(localization.revision).toBe(captured.revision)
    expect(localization.revisions).toBe(captured.revisions)
  })
})
