import { assetsValidationMessages, assetsWriteSchema } from '@kobato/api/floor/settings/sections/assets'
import { securitySchema, securityValidationMessages } from '@kobato/api/floor/settings/sections/security'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { zodIssuesToWire, englishTextFor } from '@kobato/server/infra/http/errors'
import { assertRecord } from '@kobato/server/tests/utils/assert'
import { describe, expect, it } from 'vitest'

function issueOf(
  schema: { safeParse: (input: unknown) => { success: boolean; error?: { issues: unknown[] } } },
  input: unknown,
) {
  const parsed = schema.safeParse(input)
  expect(parsed.success).toBe(false)
  return zodIssuesToWire(testFixture<Parameters<typeof zodIssuesToWire>[0]>(parsed.error!.issues))[0]
}

const VALID_ASSETS = {
  asset: { host: 'cdn.example.com', scheme: 'https' },
  storage: {
    enabled: false,
    endpoint: '',
    region: '',
    bucket: '',
    accessKeyId: '',
    secretAccessKey: '',
    forcePathStyle: false,
    urlTemplate: '',
  },
  upload: { maxBytes: 1024 * 1024, jpegQuality: 82 },
}

describe('settings/assets — typed validation messages', () => {
  it('maps the plaintext-endpoint rule to a descriptor with its path', () => {
    const wire = issueOf(assetsWriteSchema, {
      ...VALID_ASSETS,
      storage: { ...VALID_ASSETS.storage, endpoint: 'http://minio.internal:9000' },
    })

    expect(wire).toMatchObject({
      messageKey: assetsValidationMessages.endpointHttps,
      code: 'custom',
      path: ['storage', 'endpoint'],
    })
    expect(englishTextFor(wire)).toContain('HTTPS')
    expect(englishTextFor(wire)).not.toMatch(/[\u3400-\u4DBF\u4E00-\u9FFF]/)
  })

  it('maps the URL-template rule, keeping the literal {src} placeholder', () => {
    const wire = issueOf(assetsWriteSchema, {
      ...VALID_ASSETS,
      storage: { ...VALID_ASSETS.storage, urlTemplate: 'http://cdn.example.com/{src}?w={width}' },
    })

    expect(wire.messageKey).toBe(assetsValidationMessages.urlTemplate)
    expect(wire.path).toEqual(['storage', 'urlTemplate'])
    expect(englishTextFor(wire)).toContain('{src}')
  })

  it('lists the offending S3 field as a param in the required-field rule', () => {
    const wire = issueOf(assetsWriteSchema, {
      ...VALID_ASSETS,
      storage: { ...VALID_ASSETS.storage, enabled: true },
    })

    expect(wire.messageKey).toBe(assetsValidationMessages.s3FieldRequired)
    expect(typeof assertRecord(wire.params).label).toBe('string')
    expect(wire.path?.[0]).toBe('storage')
  })

  it('keeps robots.txt and host-name messages typed', () => {
    const robots = issueOf(assetsWriteSchema, {
      ...VALID_ASSETS,
      branding: { robotsTxt: 'User-agent: *\nDisallow: /\u00e9' },
    })
    expect(robots.messageKey).toBe(assetsValidationMessages.robotsPrintable)
    expect(robots.path).toEqual(['branding', 'robotsTxt'])

    const host = issueOf(assetsWriteSchema, {
      ...VALID_ASSETS,
      asset: { host: 'bad host!', scheme: 'https' },
    })
    expect(host.messageKey).toBe(assetsValidationMessages.bucketName)
    expect(host.path).toEqual(['asset', 'host'])
  })
})

describe('settings/security — typed validation messages', () => {
  it('maps the dangerous CSRF exemption rule to a descriptor with its path', () => {
    const wire = issueOf(securitySchema, { csrf: { enabled: true, exemptPaths: ['/rpc/anything'] } })

    expect(wire).toMatchObject({
      messageKey: securityValidationMessages.dangerousExemptPath,
      code: 'custom',
      path: ['csrf', 'exemptPaths'],
    })
    expect(englishTextFor(wire)).toContain('/rpc/')
    expect(englishTextFor(wire)).not.toMatch(/[\u3400-\u4DBF\u4E00-\u9FFF]/)
  })
})
