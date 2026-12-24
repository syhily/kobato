import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { BLOG_SETTINGS_SNAPSHOT_SLOT } from '../../../../../src/floor/settings/snapshot'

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

  it('mints a different boot id per module evaluation (a restart never reuses tokens)', async () => {
    async function freshBootRevision(): Promise<string> {
      vi.resetModules()
      const { BLOG_SETTINGS_SNAPSHOT_SLOT: freshSlot } = await import('../../../../../src/floor/settings/snapshot')
      freshSlot.write(TEST_BLOG_SETTINGS_BUNDLE)
      return freshSlot.readSnapshot().revision
    }

    const first = await freshBootRevision()
    const second = await freshBootRevision()

    expect(boot(first)).not.toBe(boot(second))
  })
})
