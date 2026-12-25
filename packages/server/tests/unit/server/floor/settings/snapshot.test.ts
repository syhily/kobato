import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { BLOG_SETTINGS_SNAPSHOT_SLOT } from '@kobato/server/infra/settings-holder'
import { afterEach, describe, expect, it } from 'vitest'

const seq = (revision: string): number => Number(revision.slice(revision.lastIndexOf(':') + 1))
const boot = (revision: string): string => revision.slice(0, revision.lastIndexOf(':'))

describe('settings/snapshot — revision token', () => {
  afterEach(() => {
    BLOG_SETTINGS_SNAPSHOT_SLOT.write(TEST_BLOG_SETTINGS_BUNDLE)
  })

  it('is `<bootId>:<zero-padded counter>`, with an explicit pre-install token', () => {
    BLOG_SETTINGS_SNAPSHOT_SLOT.write(null)
    const preInstall = BLOG_SETTINGS_SNAPSHOT_SLOT.readSnapshot()

    expect(preInstall.bundle).toBeNull()
    expect(preInstall.revision).toMatch(/^.+:\d{10}$/)
  })

  it('increments the counter in place without changing the boot id', () => {
    BLOG_SETTINGS_SNAPSHOT_SLOT.write(TEST_BLOG_SETTINGS_BUNDLE)
    const first = BLOG_SETTINGS_SNAPSHOT_SLOT.readSnapshot()

    BLOG_SETTINGS_SNAPSHOT_SLOT.write(TEST_BLOG_SETTINGS_BUNDLE)
    const second = BLOG_SETTINGS_SNAPSHOT_SLOT.readSnapshot()

    expect(boot(second.revision)).toBe(boot(first.revision))
    expect(seq(second.revision)).toBe(seq(first.revision) + 1)
    expect(second.revision > first.revision).toBe(true)
  })

  it('mints independent boot ids and monotonic sequences per store instance', async () => {
    const { createSettingsStore } = await import('@kobato/server/infra/settings-store')
    const firstStore = createSettingsStore(null)
    const secondStore = createSettingsStore(null)

    firstStore.write(TEST_BLOG_SETTINGS_BUNDLE)
    secondStore.write(TEST_BLOG_SETTINGS_BUNDLE)
    firstStore.write(TEST_BLOG_SETTINGS_BUNDLE)

    const first = firstStore.snapshot().revision
    const second = secondStore.snapshot().revision
    expect(boot(first)).not.toBe(boot(second))
    expect(seq(first)).toBe(2)
    expect(seq(second)).toBe(1)
  })
})
