import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { captureAppSnapshot, getProcessSettingsStore } from '@kobato/server/infra/settings-holder'
import { lazyAppAccessors } from '@kobato/server/tests/utils/lazy-app-accessors'
import { afterEach, describe, expect, it, vi } from 'vitest'

describe('lazyAppAccessors', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns the caller-supplied settings without reading the snapshot slot', () => {
    const readSnapshot = vi.spyOn(getProcessSettingsStore(), 'snapshot')
    const override = { ...TEST_BLOG_SETTINGS_BUNDLE }
    const accessors = lazyAppAccessors({ settings: override, store: getProcessSettingsStore() })

    expect(accessors.settings).toBe(override)
    expect(readSnapshot).not.toHaveBeenCalled()
  })

  it('treats an explicit null settings override as a value rather than an absence', () => {
    const readSnapshot = vi.spyOn(getProcessSettingsStore(), 'snapshot')
    const accessors = lazyAppAccessors({ settings: null, store: getProcessSettingsStore() })

    expect(accessors.settings).toBeNull()
    expect(readSnapshot).not.toHaveBeenCalled()
  })

  it('delegates to the lazy snapshot only once the getters are read', () => {
    const expectedLocalization = captureAppSnapshot().localization
    const readSnapshot = vi.spyOn(getProcessSettingsStore(), 'snapshot')
    const accessors = lazyAppAccessors({ store: getProcessSettingsStore() })

    readSnapshot.mockClear()
    expect(readSnapshot).not.toHaveBeenCalled()

    expect(accessors.settings).toEqual(TEST_BLOG_SETTINGS_BUNDLE)
    expect(accessors.localization).toEqual(expectedLocalization)
    expect(readSnapshot).toHaveBeenCalledTimes(1)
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
    expect(localization.revisions).toEqual(captured.revisions)
  })

  it('lets supplied timeFormat, revision and revisions win over the captured fallbacks', () => {
    const captured = captureAppSnapshot().localization
    const revisions = { ...captured.revisions, listing: 'rev-listing-override' }
    const accessors = lazyAppAccessors({
      localization: {
        locale: 'en-US',
        timeZone: 'UTC',
        timeFormat: 'yyyy/LL/dd',
        revision: 'rev-override',
        revisions,
      },
    })
    const localization = accessors.localization

    expect(localization.timeFormat).toBe('yyyy/LL/dd')
    expect(localization.revision).toBe('rev-override')
    expect(localization.revisions).toEqual(revisions)
  })
})
