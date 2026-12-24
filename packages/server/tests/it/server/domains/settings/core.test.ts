import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { setting } from '@kobato/db/sqlite/schema/config'
import { computeSecretMasks } from '@kobato/server/domains/settings/masks'
import {
  __clearSectionChangeHandlersForTests,
  registerSectionChangeHandler,
} from '@kobato/server/domains/settings/section-changes'
import { refreshBlogSettings, updateBlogSettingsSection } from '@kobato/server/domains/settings/service'
import { SECRET_FIELDS } from '@kobato/server/floor/settings/secrets'
import { DomainError } from '@kobato/server/infra/http/errors'
import { __clearLogCaptureForTests, __logCaptureForTests } from '@kobato/server/infra/logger'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { assertInstance, assertRecord, assertString } from '@kobato/server/tests/utils/assert'
import { resetBlogSettingsForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
  resetBlogSettingsForTests()
  __clearSectionChangeHandlersForTests()
  __clearLogCaptureForTests()
  await db.insert(setting).values([
    {
      scope: 'blog.general',
      data: {
        title: 'Test Blog',
        description: 'A test blog',
        website: 'https://example.com',
        keywords: ['test'],
        author: { name: 'Test Author', email: 'test@example.com', url: 'https://example.com' },
        locale: 'zh-CN',
        timeZone: 'Asia/Shanghai',
        timeFormat: 'relative',
        initialYear: 2024,
      },
    },
    {
      scope: 'blog.assets',
      data: {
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
        upload: { maxBytes: 5 * 1024 * 1024, jpegQuality: 85 },
      },
    },
  ])
})

describe('server/domains/settings/services/core', () => {
  it('rejects the write through the shared defaults validator when the section seed is corrupt', async () => {
    const mutableRegistry = unsafeCast<Record<string, { defaults: unknown }>>(SECTION_REGISTRY)
    const original = SECTION_REGISTRY.limits
    mutableRegistry.limits = { ...original, defaults: { maxRequestBodySize: 'ten' } }
    try {
      const error = await updateBlogSettingsSection(db, 'limits', {}, null, {
        currentBundle: getBlogSettingsBundleSync(),
      }).catch((e: unknown) => e)

      expect(error).toBeInstanceOf(DomainError)
      const failure = assertInstance(error, DomainError)
      expect(failure.code).toBe('INTERNAL_SERVER_ERROR')
      expect(failure.descriptor.messageKey).toBe('admin.settings.errors.defaultsInvalid')
      expect(failure.descriptor.params).toEqual({
        scope: 'blog.limits',
        path: 'maxRequestBodySize',
        message: 'Invalid input: expected a number, received NaN',
      })
    } finally {
      mutableRegistry.limits = original
    }

    const rows = await db.select().from(setting).where(eq(setting.scope, 'blog.limits'))
    expect(rows).toHaveLength(0)
  })

  it('runs the section change handler only after the refreshed snapshot is visible', async () => {
    let observed: number | undefined
    registerSectionChangeHandler('limits', () => {
      observed = getBlogSettingsBundleSync()?.limits?.maxRequestBodySize
    })

    const result = await updateBlogSettingsSection(db, 'limits', { maxRequestBodySize: 2048 }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })

    expect(result.bundle?.limits?.maxRequestBodySize).toBe(2048)
    expect(observed).toBe(2048)
  })

  it('surfaces a section change handler failure as a save warning', async () => {
    registerSectionChangeHandler('limits', () => {
      throw new Error('reschedule blew up')
    })

    const result = await updateBlogSettingsSection(db, 'limits', { maxRequestBodySize: 2048 }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })

    expect(result.bundle?.limits?.maxRequestBodySize).toBe(2048)
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toMatchObject({ messageKey: 'admin.settings.warnings.sectionChangeFailed' })
  })

  it('reports no warnings when the section change handler succeeds', async () => {
    registerSectionChangeHandler('limits', () => undefined)

    const result = await updateBlogSettingsSection(db, 'limits', { maxRequestBodySize: 2048 }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })

    expect(result.warnings).toEqual([])
  })

  it('awaits the handler and does not swallow synchronous errors', async () => {
    const error = new Error('sync handler failed')
    registerSectionChangeHandler('limits', () => {
      throw error
    })

    const result = await updateBlogSettingsSection(db, 'limits', { maxRequestBodySize: 2048 }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })

    expect(result.bundle?.limits?.maxRequestBodySize).toBe(2048)
    expect(result.warnings).toHaveLength(1)
    expect(__logCaptureForTests()).toContainEqual(
      expect.objectContaining({
        level: 'error',
        msg: 'Section change handler failed',
        ctx: { section: 'limits', error: String(error) },
      }),
    )
    const rows = await db.select().from(setting).where(eq(setting.scope, 'blog.limits'))
    expect(rows).toHaveLength(1)
    expect(rows[0].data).toMatchObject({ maxRequestBodySize: 2048 })
  })

  it('awaits the handler and does not swallow asynchronous rejections', async () => {
    const error = new Error('async handler failed')
    registerSectionChangeHandler('limits', async () => {
      throw error
    })

    const result = await updateBlogSettingsSection(db, 'limits', { maxRequestBodySize: 2048 }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })

    expect(result.bundle?.limits?.maxRequestBodySize).toBe(2048)
    expect(result.warnings).toHaveLength(1)
    expect(__logCaptureForTests()).toContainEqual(
      expect.objectContaining({
        level: 'error',
        msg: 'Section change handler failed',
        ctx: { section: 'limits', error: String(error) },
      }),
    )
  })
})

describe('server/domains/settings/services/core — assets write-path URL rules', () => {
  async function patchError(payload: unknown): Promise<DomainError> {
    const error = await updateBlogSettingsSection(db, 'assets', payload, null, {
      currentBundle: getBlogSettingsBundleSync(),
    }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(DomainError)
    return assertInstance(error, DomainError)
  }

  it('rejects an http:// storage endpoint on write', async () => {
    const error = await patchError({ storage: { endpoint: 'http://minio.internal:9000' } })

    expect(error.code).toBe('BAD_REQUEST')
    const issue = error.issues?.find((candidate) => candidate.path?.join('.') === 'storage.endpoint')
    expect(issue).toBeDefined()
    expect(assertString(assertRecord(issue).fallbackMessage)).toContain('HTTPS')
  })

  it('rejects a CDN template that is not an https URL carrying {src}', async () => {
    const error = await patchError({ storage: { urlTemplate: 'http://cdn.example.com/{src}?w={width}' } })

    expect(error.issues).toContainEqual(expect.objectContaining({ path: ['storage', 'urlTemplate'] }))
  })

  it('rejects a scheme-carrying or protocol-relative suffix template', async () => {
    for (const urlTemplate of ['//evil.example.com/x?w={width}', 'javascript:alert(1)']) {
      const error = await patchError({ storage: { urlTemplate } })
      expect(error.issues).toContainEqual(expect.objectContaining({ path: ['storage', 'urlTemplate'] }))
    }
  })

  it('accepts an https full-URL template and a scheme-less suffix template', async () => {
    const full = await updateBlogSettingsSection(
      db,
      'assets',
      { storage: { urlTemplate: 'https://cdn.example.com/fit?url={src}&w={width}' } },
      null,
    )
    expect(full.bundle?.assets?.storage.urlTemplate).toBe('https://cdn.example.com/fit?url={src}&w={width}')

    const suffix = await updateBlogSettingsSection(
      db,
      'assets',
      { storage: { urlTemplate: '?x-oss-process=image/resize,w_{width}' } },
      null,
    )
    expect(suffix.bundle?.assets?.storage.urlTemplate).toBe('?x-oss-process=image/resize,w_{width}')
  })

  it('keeps hydrating a stored http:// endpoint (the rule is write-only)', async () => {
    await db
      .update(setting)
      .set({
        data: {
          asset: { host: 'cdn.example.com', scheme: 'https' },
          storage: {
            enabled: true,
            endpoint: 'http://minio.internal:9000',
            region: 'us-east-1',
            bucket: 'assets',
            accessKeyId: 'AKIA',
            secretAccessKey: 'secret',
            forcePathStyle: true,
            urlTemplate: '',
          },
          upload: { maxBytes: 5 * 1024 * 1024, jpegQuality: 85 },
        },
      })
      .where(eq(setting.scope, 'blog.assets'))

    const bundle = await refreshBlogSettings(db)

    expect(bundle?.assets?.storage.enabled).toBe(true)
    expect(bundle?.assets?.storage.endpoint).toBe('http://minio.internal:9000')
  })
})

describe('computeSecretMasks', () => {
  it('derives a last-4 mask for every SECRET_FIELDS entry', () => {
    const bundle = unsafeCast<BlogSettingsBundle>({
      mail: { mail: { smtpPass: 'pass-bb22', mailgunApiKey: 'mg-cc33' } },
      assets: { storage: { secretAccessKey: 's3-dd44' } },
      comments: { comments: { githubToken: 'ghp-ee55' } },
      backup: { encryption: { password: 'bk-ff66' } },
      observability: { observability: { password: 'obs-gg77', rumClientToken: 'rum-hh88' } },
    })

    const masks = computeSecretMasks(bundle)

    for (const { maskKey } of SECRET_FIELDS) {
      expect(masks[maskKey]).not.toBeNull()
    }
    expect(masks).toEqual({
      mailSmtpPassMask: 'bb22',
      mailMailgunApiKeyMask: 'cc33',
      assetsSecretAccessKeyMask: 'dd44',
      commentsGithubTokenMask: 'ee55',
      backupEncryptionPasswordMask: 'ff66',
      observabilityPasswordMask: 'gg77',
      observabilityRumClientTokenMask: 'hh88',
    })
  })

  it('returns null masks when secrets are missing or empty', () => {
    const bundle = unsafeCast<BlogSettingsBundle>({
      mail: { mail: { smtpPass: 'pass-bb22', mailgunApiKey: null } },
      assets: null,
    })

    const masks = computeSecretMasks(bundle)

    expect(masks).toEqual({
      mailSmtpPassMask: 'bb22',
      mailMailgunApiKeyMask: null,
      assetsSecretAccessKeyMask: null,
      commentsGithubTokenMask: null,
      backupEncryptionPasswordMask: null,
      observabilityPasswordMask: null,
      observabilityRumClientTokenMask: null,
    })
  })
})
