import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { deepFreeze } from '@kobato/test/deep-freeze'
import { describe, expect, it } from 'vitest'

import { redactSecretsFromBundle } from '../../../../../../src/domains/settings/services/masks'
import { SECRET_FIELDS } from '../../../../../../src/floor/settings/secrets'

function bundleWithSecrets(): BlogSettingsBundle {
  const bundle = structuredClone(TEST_BLOG_SETTINGS_BUNDLE)
  bundle.mail!.mail.smtpPass = 'pass-bb22'
  bundle.mail!.mail.mailgunApiKey = 'mg-cc33'
  bundle.assets!.storage.secretAccessKey = 's3-dd44'
  bundle.comments!.comments.githubToken = 'ghp-ee55'
  return bundle
}

describe('redactSecretsFromBundle', () => {
  it('blanks every configured secret and keeps the sibling fields intact', () => {
    const redacted = redactSecretsFromBundle(bundleWithSecrets())

    expect(redacted.mail?.mail.smtpPass).toBe('')
    expect(redacted.mail?.mail.mailgunApiKey).toBe('')
    expect(redacted.assets?.storage.secretAccessKey).toBe('')
    expect(redacted.comments?.comments.githubToken).toBe('')
    expect(redacted.mail?.mail.smtpHost).toBe(TEST_BLOG_SETTINGS_BUNDLE.mail?.mail.smtpHost)
    expect(redacted.mail?.mail.sender).toBe(TEST_BLOG_SETTINGS_BUNDLE.mail?.mail.sender)
    expect(redacted.assets?.storage.accessKeyId).toBe(TEST_BLOG_SETTINGS_BUNDLE.assets?.storage.accessKeyId)
    expect(redacted.assets?.asset).toEqual(TEST_BLOG_SETTINGS_BUNDLE.assets?.asset)
    expect(redacted.security).toEqual(TEST_BLOG_SETTINGS_BUNDLE.security)
    expect(redacted.limits).toEqual(TEST_BLOG_SETTINGS_BUNDLE.limits)
  })

  it('never mutates the input bundle, even when it is deep-frozen', () => {
    const frozen = deepFreeze(bundleWithSecrets())

    const redacted = redactSecretsFromBundle(frozen)

    expect(redacted).not.toBe(frozen)
    expect(frozen.mail?.mail.smtpPass).toBe('pass-bb22')
    expect(frozen.assets?.storage.secretAccessKey).toBe('s3-dd44')
  })

  it('skips null sections and absent secret slots without inventing buckets', () => {
    const bundle = bundleWithSecrets()
    bundle.mail = null
    bundle.assets!.storage.secretAccessKey = ''

    const redacted = redactSecretsFromBundle(bundle)

    expect(redacted.mail).toBeNull()
    expect(redacted.assets?.storage.secretAccessKey).toBe('')
  })

  it('covers every SECRET_FIELDS entry — a new secret cannot escape redaction', () => {
    const redacted = redactSecretsFromBundle(bundleWithSecrets())

    for (const { bundleKey, path, field } of SECRET_FIELDS) {
      const section = unsafeCast<Record<string, Record<string, unknown>> | null>(redacted[bundleKey])
      expect(section?.[path][field]).toBe('')
    }
  })
})
