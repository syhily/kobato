import { adminSettingsUpdateOutput, fullSettingsBundleSchema } from '@kobato/api/contracts/admin/settings'
import { applySectionUpdateToBootstrap, projectAdminSettingsBundle } from '@kobato/api/floor/settings/projection'
import {
  TEST_SECRET_MASKS,
  testAdminBootstrapOutput,
  TEST_BLOG_SETTINGS_BUNDLE,
} from '@kobato/api/tests/utils/blog-settings'
import { describe, expect, it } from 'vitest'

describe('applySectionUpdateToBootstrap', () => {
  it('replaces only the saved section and updates masks from the update envelope', () => {
    const prev = testAdminBootstrapOutput()
    const nextMail = {
      mail: {
        ...prev.bundle.mail.mail,
        transport: 'smtp' as const,
      },
    }
    const update = adminSettingsUpdateOutput.parse({
      section: 'mail',
      value: nextMail,
      masks: { ...prev.masks, mailSmtpPassMask: '9999' },
      warnings: [],
    })
    const next = applySectionUpdateToBootstrap(prev, update)

    expect(next.bundle.mail.mail.transport).toBe('smtp')
    expect(next.masks.mailSmtpPassMask).toBe('9999')
    expect(next.bundle.siteIdentity).toBe(prev.bundle.siteIdentity)
    expect(next.bundle.assets).toBe(prev.bundle.assets)
  })

  it('keeps projected secret masks aligned for observability updates (previously missing masks bug)', () => {
    const prev = testAdminBootstrapOutput(fullSettingsBundleSchema.parse(TEST_BLOG_SETTINGS_BUNDLE))
    const value = {
      ...prev.bundle.observability,
      observability: { ...prev.bundle.observability.observability, enabled: true },
    }
    const next = applySectionUpdateToBootstrap(
      prev,
      adminSettingsUpdateOutput.parse({
        section: 'observability',
        value,
        masks: { ...prev.masks, observabilityPasswordMask: 'ab12' },
        warnings: [],
      }),
    )
    expect(next.masks.observabilityPasswordMask).toBe('ab12')
    expect(next.bundle.observability.observability.enabled).toBe(true)
  })

  it('projects all 19 bundle slices deterministically from a full settings bundle', () => {
    const full = fullSettingsBundleSchema.parse(TEST_BLOG_SETTINGS_BUNDLE)
    const projected = projectAdminSettingsBundle(full, TEST_SECRET_MASKS)
    expect(Object.keys(projected)).toHaveLength(19)
    expect(projected.mail.mail.transport).toBe(full.mail.mail.transport)
  })
})
