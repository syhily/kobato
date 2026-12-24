import { describe, expect, it } from 'vitest'
import z from 'zod'

import { adminSettingsBootstrapOutputSchema } from '../../../../src/contracts/admin/settings'
import {
  projectAssetsForAdmin,
  projectBackupForAdmin,
  projectCommentsForAdmin,
  projectMailForAdmin,
} from '../../../../src/floor/settings/projection'
import { SECRET_MASK_KEYS } from '../../../../src/floor/settings/secret-masks'
import {
  ASSETS_STORAGE_INSTALL_DEFAULTS,
  assetsLoaderShapeSchema,
  assetsSchema,
  assetsStorageSchema,
} from '../../../../src/floor/settings/sections/assets'
import { backupDefaults, backupLoaderShapeSchema, backupSchema } from '../../../../src/floor/settings/sections/backup'
import {
  commentsDefaults,
  commentsLoaderShapeSchema,
  commentsSchema,
} from '../../../../src/floor/settings/sections/comments'
import { mailDefaults, mailLoaderShapeSchema, mailSchema } from '../../../../src/floor/settings/sections/mail'

type SchemaShape = Record<string, z.core.$ZodType>

function objectShapeOf(schema: z.core.$ZodType): SchemaShape | null {
  let current = schema
  for (;;) {
    if (current instanceof z.ZodObject) {
      return current.shape
    }
    if (
      current instanceof z.ZodDefault ||
      current instanceof z.ZodOptional ||
      current instanceof z.ZodNullable ||
      current instanceof z.ZodReadonly ||
      current instanceof z.ZodCatch
    ) {
      current = current._zod.def.innerType
      continue
    }
    if (current instanceof z.ZodPipe) {
      current = current._zod.def.out
      continue
    }
    return null
  }
}

function isDefaultBearing(schema: z.core.$ZodType): boolean {
  let current = schema
  for (;;) {
    if (current instanceof z.ZodDefault) {
      return true
    }
    if (
      current instanceof z.ZodCatch ||
      current instanceof z.ZodOptional ||
      current instanceof z.ZodNullable ||
      current instanceof z.ZodReadonly
    ) {
      current = current._zod.def.innerType
      continue
    }
    if (current instanceof z.ZodPipe) {
      if (isDefaultBearing(current._zod.def.in)) {
        return true
      }
      current = current._zod.def.out
      continue
    }
    return false
  }
}

function expectDefaultsCarried(defaults: Record<string, unknown>, schema: z.core.$ZodType): void {
  const shape = objectShapeOf(schema)
  if (shape === null) {
    expect.unreachable('the defaults schema must unwrap to an object shape')
  }
  for (const [key, field] of Object.entries(shape)) {
    if (isDefaultBearing(field)) {
      expect(Object.hasOwn(defaults, key), `default-bearing key "${key}" must be present in the defaults`).toBe(true)
    }
  }
}

function expectBucketKeysParity(storedBucket: z.core.$ZodType, loaderBucket: z.core.$ZodType, label: string): void {
  const storedShape = objectShapeOf(storedBucket)
  const loaderShape = objectShapeOf(loaderBucket)
  if (storedShape === null || loaderShape === null) {
    expect.unreachable(`bucket "${label}" must unwrap to an object shape on both sides`)
  }
  expect(Object.keys(loaderShape)).toEqual(Object.keys(storedShape))
}

function keysWithRenames(shape: SchemaShape, renames: Map<string, string>): string[] {
  return Object.keys(shape).map((key) => renames.get(key) ?? key)
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function expectNoUndefinedValues(value: unknown, path = '$'): void {
  if (!isObject(value)) {
    return
  }
  for (const [key, child] of Object.entries(value)) {
    expect(child, `${path}.${key} must not be undefined`).not.toBeUndefined()
    expectNoUndefinedValues(child, `${path}.${key}`)
  }
}

describe('secret masks contract parity', () => {
  it('builds the bootstrap masks schema keys from SECRET_MASK_KEYS in order', () => {
    const masksShape = objectShapeOf(adminSettingsBootstrapOutputSchema.shape.masks)
    if (masksShape === null) {
      expect.unreachable('the bootstrap masks schema must be an object schema')
    }
    expect(Object.keys(masksShape)).toEqual([...SECRET_MASK_KEYS])
  })
})

describe('mail admin shape parity', () => {
  const secretRenames = new Map<string, string>([
    ['smtpPass', 'smtpPassMask'],
    ['mailgunApiKey', 'mailgunApiKeyMask'],
  ])

  it('derives the loader keys from the stored keys with the two secret renames', () => {
    expect(Object.keys(mailLoaderShapeSchema.shape.mail.shape)).toEqual(
      keysWithRenames(mailSchema.shape.mail.shape, secretRenames),
    )
  })

  it('mail defaults parse and carry every default-bearing key', () => {
    expect(mailSchema.parse(mailDefaults)).toBeDefined()
    expectDefaultsCarried(mailDefaults.mail, mailSchema.shape.mail)
  })

  it('projects a full stored mail value into a value the loader schema parses', () => {
    const stored = mailSchema.parse({
      mail: { ...mailDefaults.mail, smtpPass: 'smtp-pass-wxyz', mailgunApiKey: 'mg-key-1234' },
    })
    const projected = projectMailForAdmin(stored)
    const parsed = mailLoaderShapeSchema.parse(projected)
    expect(parsed.mail.smtpPassMask).toBe('wxyz')
    expect(parsed.mail.mailgunApiKeyMask).toBe('1234')
    expectNoUndefinedValues(projected)
    expect(projected).toStrictEqual(parsed)
  })

  it('projects secrets-masked mail, with explicit masks, into a value the loader schema parses', () => {
    const redacted = mailSchema.parse({
      mail: { ...mailDefaults.mail, smtpPass: '', mailgunApiKey: '' },
    })
    const projected = projectMailForAdmin(redacted, { smtpPassMask: '••••pass', mailgunApiKeyMask: '••••mgkey' })
    const parsed = mailLoaderShapeSchema.parse(projected)
    expect(parsed.mail.smtpPassMask).toBe('••••pass')
    expect(parsed.mail.mailgunApiKeyMask).toBe('••••mgkey')
    expectNoUndefinedValues(projected)
    expect(projected).toStrictEqual(parsed)
  })
})

describe('comments admin shape parity', () => {
  const secretRenames = new Map<string, string>([['githubToken', 'githubTokenMask']])

  it('derives the loader keys from the stored keys with the secret rename', () => {
    expect(Object.keys(commentsLoaderShapeSchema.shape.comments.shape)).toEqual(
      keysWithRenames(commentsSchema.shape.comments.shape, secretRenames),
    )
    expect(Object.keys(commentsLoaderShapeSchema.shape.comments.shape.avatar.shape)).toEqual(
      Object.keys(commentsSchema.shape.comments.shape.avatar.shape),
    )
  })

  it('comments defaults parse and carry every default-bearing key', () => {
    expect(commentsSchema.parse(commentsDefaults)).toBeDefined()
    expectDefaultsCarried(commentsDefaults.comments, commentsSchema.shape.comments)
    expectDefaultsCarried(commentsDefaults.comments.avatar, commentsSchema.shape.comments.shape.avatar)
  })

  it('projects a full stored comments value into a value the loader schema parses', () => {
    const stored = commentsSchema.parse({
      comments: { ...commentsDefaults.comments, githubToken: 'ghp-secret-99zz' },
    })
    const projected = projectCommentsForAdmin(stored)
    const parsed = commentsLoaderShapeSchema.parse(projected)
    expect(parsed.comments.githubTokenMask).toBe('99zz')
    expectNoUndefinedValues(projected)
    expect(projected).toStrictEqual(parsed)
  })

  it('projects secrets-masked comments, with an explicit mask, into a value the loader schema parses', () => {
    const redacted = commentsSchema.parse({
      comments: { ...commentsDefaults.comments, githubToken: '' },
    })
    const projected = projectCommentsForAdmin(redacted, '••••token')
    const parsed = commentsLoaderShapeSchema.parse(projected)
    expect(parsed.comments.githubTokenMask).toBe('••••token')
    expectNoUndefinedValues(projected)
    expect(projected).toStrictEqual(parsed)
  })
})

describe('backup admin shape parity', () => {
  const storedBuckets: SchemaShape = backupSchema.shape
  const loaderBuckets: SchemaShape = backupLoaderShapeSchema.shape
  const defaultsBuckets: Record<string, Record<string, unknown>> = backupDefaults

  it('derives the loader keys from the stored keys plus the hoisted passwordMask', () => {
    expect(Object.keys(loaderBuckets)).toEqual([...Object.keys(storedBuckets), 'passwordMask'])
    for (const bucket of Object.keys(storedBuckets)) {
      expectBucketKeysParity(storedBuckets[bucket], loaderBuckets[bucket], bucket)
    }
  })

  it('backup defaults parse and carry every default-bearing key', () => {
    expect(backupSchema.parse(backupDefaults)).toBeDefined()
    expectDefaultsCarried(backupDefaults, backupSchema)
    for (const bucket of Object.keys(storedBuckets)) {
      expectDefaultsCarried(defaultsBuckets[bucket], storedBuckets[bucket])
    }
  })

  it('projects a full stored backup value into a value the loader schema parses', () => {
    const stored = backupSchema.parse({
      scheduled: { ...backupDefaults.scheduled, dayOfWeek: 1, dayOfMonth: 15 },
      retention: { ...backupDefaults.retention },
      encryption: { enabled: true, password: 'long-passphrase' },
    })
    const projected = projectBackupForAdmin(stored)
    const parsed = backupLoaderShapeSchema.parse(projected)
    expect(parsed.passwordMask).toBe('rase')
    expect(parsed.encryption.password).toBe('long-passphrase')
    expectNoUndefinedValues(projected)
    expect(projected).toStrictEqual(parsed)
  })

  it('projects secrets-masked backup, with an explicit mask, into a value the loader schema parses', () => {
    const redacted = backupSchema.parse(backupDefaults)
    const projected = projectBackupForAdmin(redacted, '••••pass')
    const parsed = backupLoaderShapeSchema.parse(projected)
    expect(parsed.passwordMask).toBe('••••pass')
    expectNoUndefinedValues(projected)
    expect(projected).toStrictEqual(parsed)
  })
})

describe('assets admin shape parity', () => {
  const storedAssets = {
    asset: { host: 'cdn.example.com', scheme: 'https' as const },
    storage: {
      enabled: true,
      endpoint: 'https://s3.example.com',
      region: 'us-east-1',
      bucket: 'kobato',
      accessKeyId: 'AKIATEST',
      secretAccessKey: '0123456789abcdef',
      forcePathStyle: true,
      urlTemplate: 'https://cdn.example.com/{src}',
    },
    upload: { maxBytes: 8 * 1024 * 1024, jpegQuality: 82 },
  }
  const storedBuckets: SchemaShape = assetsSchema.shape
  const loaderBuckets: SchemaShape = assetsLoaderShapeSchema.shape

  it('derives the loader keys from the stored keys with the storage secret hoisted to the top-level mask', () => {
    const storedKeys = Object.keys(storedBuckets)
    const afterStorage = storedKeys.indexOf('storage') + 1
    const expected = [...storedKeys.slice(0, afterStorage), 'secretAccessKeyMask', ...storedKeys.slice(afterStorage)]
    expect(Object.keys(loaderBuckets)).toEqual(expected)
    const expectedStorageKeys = Object.keys(assetsStorageSchema.shape).filter((key) => key !== 'secretAccessKey')
    expect(Object.keys(assetsLoaderShapeSchema.shape.storage.shape)).toEqual(expectedStorageKeys)
    expect(Object.keys(assetsLoaderShapeSchema.shape.branding.shape)).toEqual(
      Object.keys(assetsSchema.shape.branding.unwrap().shape),
    )
    for (const bucket of storedKeys) {
      if (bucket === 'branding' || bucket === 'storage') {
        continue
      }
      expectBucketKeysParity(storedBuckets[bucket], loaderBuckets[bucket], bucket)
    }
  })

  it('parses the storage install defaults against the stored storage and upload schemas', () => {
    expect(assetsStorageSchema.parse(ASSETS_STORAGE_INSTALL_DEFAULTS.storage)).toBeDefined()
    expect(assetsSchema.shape.upload.parse(ASSETS_STORAGE_INSTALL_DEFAULTS.upload)).toBeDefined()
  })

  it('projects a full stored assets value into a value the loader schema parses', () => {
    const stored = assetsSchema.parse(storedAssets)
    const projected = projectAssetsForAdmin(stored)
    const parsed = assetsLoaderShapeSchema.parse(projected)
    expect(parsed.secretAccessKeyMask).toBe('cdef')
    expect(parsed.branding.robotsTxt).toBe('')
    expect(parsed.branding.faviconSvg).toEqual({ etag: '' })
    expectNoUndefinedValues(projected)
    expect(projected).toStrictEqual(parsed)
  })

  it('projects secrets-masked assets, with an explicit mask, into a value the loader schema parses', () => {
    const redacted = assetsSchema.parse({
      ...storedAssets,
      storage: { ...storedAssets.storage, secretAccessKey: '' },
    })
    const projected = projectAssetsForAdmin(redacted, '••••s3key')
    const parsed = assetsLoaderShapeSchema.parse(projected)
    expect(parsed.secretAccessKeyMask).toBe('••••s3key')
    expectNoUndefinedValues(projected)
    expect(projected).toStrictEqual(parsed)
  })
})
