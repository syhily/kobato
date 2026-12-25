import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { adminSettingsUpdateOutput } from '@kobato/api/contracts/admin/settings'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { projectSectionForAdmin, projectSectionUpdateEnvelope } from '@kobato/server/domains/settings/admin-projection'
import { computeSecretMasks } from '@kobato/server/domains/settings/masks'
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

function thrownDomainError(fn: () => unknown): DomainError {
  try {
    fn()
  } catch (error) {
    return assertInstance(error, DomainError)
  }
  throw new Error('Expected the function to throw')
}

describe('projectSectionForAdmin', () => {
  it('projects the mail section into the loader shape with masks instead of secrets', () => {
    const bundle = bundleWithSecrets()

    const projected = testFixture<{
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

    const projected = testFixture<{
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

    const projected = testFixture<{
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

  it('reports a section missing from the bundle through the incomplete-settings descriptor', () => {
    const bundle = bundleWithSecrets()
    bundle.mail = null

    const error = thrownDomainError(() => projectSectionForAdmin('mail', bundle, computeSecretMasks(bundle)))

    expect(error.code).toBe('INTERNAL_SERVER_ERROR')
    expect(error.descriptor.messageKey).toBe('admin.settings.errors.incompleteSections')
    expect(error.descriptor.params).toEqual({ sections: 'mail' })
  })

  it('fails loudly with a typed DomainError when the projected slice drifts from the schema', () => {
    const bundle = bundleWithSecrets()
    bundle.limits = { ...bundle.limits!, maxRequestBodySize: testFixture<number>('ten') }

    const error = thrownDomainError(() => projectSectionForAdmin('limits', bundle, computeSecretMasks(bundle)))

    expect(error.code).toBe('INTERNAL_SERVER_ERROR')
    expect(error.descriptor).toEqual({
      messageKey: 'admin.settings.errors.projectionInvalid',
      params: {
        section: 'limits',
        path: 'maxRequestBodySize',
        message: 'Invalid input: expected a number, received NaN',
      },
      fallbackMessage:
        'The limits settings do not match the shape the admin panel expects (maxRequestBodySize): Invalid input: expected a number, received NaN',
    })
  })
})

describe('projectSectionUpdateEnvelope', () => {
  it('emits an envelope that passes the discriminated union output schema', () => {
    const bundle = bundleWithSecrets()
    const envelope = projectSectionUpdateEnvelope('limits', bundle, computeSecretMasks(bundle), [])
    const parsed = adminSettingsUpdateOutput.safeParse(envelope)
    expect(parsed.success).toBe(true)
    if (parsed.success && parsed.data.section === 'limits') {
      expect(parsed.data.value.maxRequestBodySize).toBe(envelope.value.maxRequestBodySize)
    }
  })

  it('rejects a value paired with a different section tag', () => {
    const bundle = bundleWithSecrets()
    const limitsEnvelope = projectSectionUpdateEnvelope('limits', bundle, computeSecretMasks(bundle), [])
    const swapped = { ...limitsEnvelope, section: 'security' }
    expect(adminSettingsUpdateOutput.safeParse(swapped).success).toBe(false)
  })
})
