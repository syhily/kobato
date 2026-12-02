import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { projectSectionForAdmin } from '@kobato/server/domains/settings/services/admin-projection'
import { computeSecretMasks } from '@kobato/server/domains/settings/services/masks'
import { DomainError } from '@kobato/server/infra/http/errors'
import { assertInstance } from '@kobato/server/tests/utils/assert'
import { describe, expect, it } from 'vitest'

function bundleWithSecrets(): BlogSettingsBundle {
  const bundle = structuredClone(TEST_BLOG_SETTINGS_BUNDLE)
  bundle.mail!.mail.smtpPass = 'pass-bb22'
  bundle.mail!.mail.mailgunApiKey = 'mg-cc33'
  bundle.assets!.storage.secretAccessKey = 's3-dd44'
  bundle.comments!.comments.githubToken = 'ghp-ee55'
  return bundle
}

describe('projectSectionForAdmin', () => {
  it('projects the mail section into the loader shape with masks instead of secrets', () => {
    const bundle = bundleWithSecrets()

    const projected = unsafeCast<{
      mail: Record<string, unknown>
    }>(projectSectionForAdmin('mail', bundle, computeSecretMasks(bundle)))

    expect(projected.mail.smtpPassMask).toBe('bb22')
    expect(projected.mail.mailgunApiKeyMask).toBe('cc33')
    expect('smtpPass' in projected.mail).toBe(false)
    expect('mailgunApiKey' in projected.mail).toBe(false)
    expect(projected.mail.smtpHost).toBe(bundle.mail?.mail.smtpHost)
  })

  it('projects the assets section with the storage mask and the full branding status map', () => {
    const bundle = bundleWithSecrets()

    const projected = unsafeCast<{
      storage: Record<string, unknown>
      secretAccessKeyMask: string | null
      branding: Record<string, { etag: string }>
    }>(projectSectionForAdmin('assets', bundle, computeSecretMasks(bundle)))

    expect(projected.secretAccessKeyMask).toBe('dd44')
    expect('secretAccessKey' in projected.storage).toBe(false)
    expect(projected.storage.accessKeyId).toBe(bundle.assets?.storage.accessKeyId)
    expect(projected.branding.faviconSvg).toEqual({ etag: '' })
    expect(projected.branding.robotsTxt).toBe('')
  })

  it('projects the comments section into the loader shape with the githubToken mask', () => {
    const bundle = bundleWithSecrets()

    const projected = unsafeCast<{
      comments: Record<string, unknown> & { avatar: Record<string, unknown> }
    }>(projectSectionForAdmin('comments', bundle, computeSecretMasks(bundle)))

    expect(projected.comments.githubTokenMask).toBe('ee55')
    expect('githubToken' in projected.comments).toBe(false)
    expect(projected.comments.avatar.sources).toEqual(['qq', 'github', 'gravatar'])
    expect(projected.comments.size).toBe(bundle.comments?.comments.size)
  })

  it('projects a plain section as the redacted bundle slice', () => {
    const bundle = bundleWithSecrets()

    const projected = projectSectionForAdmin('security', bundle, computeSecretMasks(bundle))

    expect(projected).toEqual(bundle.security)
  })

  it('fails loudly with a DomainError when the projected slice drifts from the schema', () => {
    const bundle = bundleWithSecrets()
    bundle.limits = { ...bundle.limits!, maxRequestBodySize: unsafeCast<number>('ten') }

    expect(() => projectSectionForAdmin('limits', bundle, computeSecretMasks(bundle))).toThrow(DomainError)
    try {
      projectSectionForAdmin('limits', bundle, computeSecretMasks(bundle))
      expect.unreachable()
    } catch (e) {
      expect(e).toBeInstanceOf(DomainError)
      expect(assertInstance(e, DomainError).code).toBe('INTERNAL_SERVER_ERROR')
      expect(assertInstance(e, DomainError).message).toContain('admin projection shape validation failed (limits)')
    }
  })
})
