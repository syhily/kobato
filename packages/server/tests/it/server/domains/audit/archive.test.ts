import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { auditLog } from '@kobato/db/sqlite/schema/config'
import { clearCapturedLogs, capturedLogs } from '@kobato/server/infra/logger'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { countingDatabaseOf } from '@kobato/server/tests/utils/counting-database'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { getTestRuntime } from '@kobato/server/tests/utils/test-runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const sendMock = vi.fn<(command: { input: unknown }) => Promise<unknown>>()
const destroyMock = vi.fn()
const middlewareStack = { addRelativeTo: vi.fn() }

vi.mock('@aws-sdk/client-s3', () => {
  class S3Client {
    send = sendMock
    destroy = destroyMock
    middlewareStack = middlewareStack
    constructor(public config: unknown) {}
  }
  class PutObjectCommand {
    constructor(public input: unknown) {}
  }
  class ListObjectsV2Command {
    constructor(public input: unknown) {}
  }
  class DeleteObjectsCommand {
    constructor(public input: unknown) {}
  }
  return { S3Client, PutObjectCommand, ListObjectsV2Command, DeleteObjectsCommand }
})

const db = getTestDb()

const OLD_DAY = new Date('2026-01-01T12:00:00Z')

async function seedAuditRow(overrides: Partial<typeof auditLog.$inferInsert> = {}): Promise<void> {
  await db.insert(auditLog).values({ action: 'login', resourceType: 'session', createdAt: OLD_DAY, ...overrides })
}

type StorageOverrides = Partial<NonNullable<(typeof TEST_BLOG_SETTINGS_BUNDLE)['assets']>['storage']>

function setS3Storage(overrides: StorageOverrides) {
  const assets = TEST_BLOG_SETTINGS_BUNDLE.assets!
  setBlogSettingsBundleForTests({
    ...TEST_BLOG_SETTINGS_BUNDLE,
    assets: { ...assets, storage: { ...assets.storage, ...overrides } },
  })
}

interface SentCommandInput {
  Key?: string
  ContentType?: string
  CacheControl?: string
  Delete?: { Objects?: { Key: string }[] }
}

function commandInput(call: number): SentCommandInput {
  return testFixture<{ input: SentCommandInput }>(sendMock.mock.calls[call][0]).input
}

const { archiveExpiredAuditLogs, cleanupExpiredArchives } = await import('@kobato/server/domains/audit/archive')
const { deleteAuditLogsByIds } = await import('@kobato/db/sqlite/operations/system/audit-log')

describe('audit/archive', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    clearCapturedLogs()
    setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
    await clearAllTables(db)
  })

  describe('archiveExpiredAuditLogs', () => {
    it('returns zeroes when no rows are past the retention cutoff', async () => {
      await seedAuditRow({ createdAt: new Date(), action: 'fresh' })

      const result = await archiveExpiredAuditLogs(db, getBlogSettingsBundleSync(), getTestRuntime())
      expect(result).toEqual({ archivedDays: 0, archivedRows: 0, deletedRows: 0 })
      expect(sendMock).not.toHaveBeenCalled()
      expect(await db.select().from(auditLog)).toHaveLength(1)
    })

    it('archives expired rows and deletes them after a successful upload', async () => {
      await seedAuditRow({ action: 'login' })
      await seedAuditRow({ action: 'logout' })
      await seedAuditRow({ createdAt: new Date(), action: 'fresh' })
      sendMock.mockResolvedValue({})

      const result = await archiveExpiredAuditLogs(db, getBlogSettingsBundleSync(), getTestRuntime())
      expect(result).toEqual({ archivedDays: 1, archivedRows: 2, deletedRows: 2 })
      expect(sendMock).toHaveBeenCalledOnce()
      const input = commandInput(0)
      expect(input.Key).toBe('audit-log/archive/2026-01-01.jsonl.gz')
      expect(input.ContentType).toBe('application/gzip')
      expect(input.CacheControl).toContain('private')

      const remaining = await db.select().from(auditLog)
      expect(remaining).toHaveLength(1)
      expect(remaining[0]?.action).toBe('fresh')
    })

    it('purges expired rows without archiving when S3 is disabled', async () => {
      setS3Storage({ enabled: false })
      await seedAuditRow()
      await seedAuditRow()
      await seedAuditRow({ createdAt: new Date(), action: 'fresh' })

      const result = await archiveExpiredAuditLogs(db, getBlogSettingsBundleSync(), getTestRuntime())
      expect(result).toEqual({ archivedDays: 0, archivedRows: 0, deletedRows: 2 })
      expect(sendMock).not.toHaveBeenCalled()
      const remaining = await db.select().from(auditLog)
      expect(remaining).toHaveLength(1)
      expect(remaining[0]?.action).toBe('fresh')
    })

    it('purges expired rows without archiving when S3 secret key is empty', async () => {
      setS3Storage({ secretAccessKey: '' })
      await seedAuditRow()

      const result = await archiveExpiredAuditLogs(db, getBlogSettingsBundleSync(), getTestRuntime())
      expect(result).toEqual({ archivedDays: 0, archivedRows: 0, deletedRows: 1 })
      expect(sendMock).not.toHaveBeenCalled()
      expect(await db.select().from(auditLog)).toHaveLength(0)
    })

    it('purges expired rows when S3 is half-configured (endpoint missing)', async () => {
      setS3Storage({ endpoint: '' })
      await seedAuditRow()

      const result = await archiveExpiredAuditLogs(db, getBlogSettingsBundleSync(), getTestRuntime())
      expect(result).toEqual({ archivedDays: 0, archivedRows: 0, deletedRows: 1 })
      expect(sendMock).not.toHaveBeenCalled()
      expect(await db.select().from(auditLog)).toHaveLength(0)
      expect(capturedLogs().filter((e) => e.level === 'warn')).toHaveLength(1)
      expect(capturedLogs()).toContainEqual(
        expect.objectContaining({
          level: 'warn',
          msg: 'S3 storage unavailable; purging expired audit logs without archiving',
        }),
      )
      expect(capturedLogs().some((e) => e.level === 'error')).toBe(false)
    })
  })

  describe('deleteAuditLogsByIds', () => {
    it('deletes in batches when the id list exceeds one batch', async () => {
      for (let i = 0; i < 5; i++) {
        await seedAuditRow()
      }
      const awaited1 = await db.select({ id: auditLog.id }).from(auditLog)
      const ids = awaited1.map((row) => row.id)
      expect(ids).toHaveLength(5)
      const { db: counting, queries } = countingDatabaseOf()

      const deleted = await deleteAuditLogsByIds(counting, ids, 2)

      expect(deleted).toBe(5)
      expect(queries.filter((q) => q.toLowerCase().startsWith('delete'))).toHaveLength(3)
      expect(await db.select().from(auditLog)).toHaveLength(0)
    })

    it('deletes nothing for an empty id list', async () => {
      const { db: counting, queries } = countingDatabaseOf()

      expect(await deleteAuditLogsByIds(counting, [])).toBe(0)
      expect(queries).toEqual([])
    })
  })

  describe('cleanupExpiredArchives', () => {
    it('deletes S3 objects older than archive retention', async () => {
      const veryOld = new Date()
      veryOld.setDate(veryOld.getDate() - 365)

      sendMock.mockResolvedValueOnce({
        Contents: [
          { Key: 'audit-log/archive/2025-01-01.jsonl.gz', Size: 10, LastModified: veryOld },
          { Key: 'audit-log/archive/2026-05-01.jsonl.gz', Size: 10, LastModified: new Date() },
        ],
      })
      sendMock.mockResolvedValueOnce({})

      const result = await cleanupExpiredArchives(getBlogSettingsBundleSync(), getTestRuntime())
      expect(result.deletedFiles).toBe(1)
      expect(sendMock).toHaveBeenCalledTimes(2)
      expect(commandInput(1).Delete?.Objects).toEqual([{ Key: 'audit-log/archive/2025-01-01.jsonl.gz' }])
    })

    it('returns zero when nothing is expired', async () => {
      sendMock.mockResolvedValueOnce({
        Contents: [{ Key: 'audit-log/archive/2026-05-01.jsonl.gz', Size: 10, LastModified: new Date() }],
      })

      const result = await cleanupExpiredArchives(getBlogSettingsBundleSync(), getTestRuntime())
      expect(result.deletedFiles).toBe(0)
      expect(sendMock).toHaveBeenCalledTimes(1)
    })

    it('skips cleanup when S3 is disabled', async () => {
      setS3Storage({ enabled: false })

      const result = await cleanupExpiredArchives(getBlogSettingsBundleSync(), getTestRuntime())
      expect(result.deletedFiles).toBe(0)
      expect(sendMock).not.toHaveBeenCalled()
    })

    it('skips cleanup when S3 secret key is empty', async () => {
      setS3Storage({ secretAccessKey: '' })

      const result = await cleanupExpiredArchives(getBlogSettingsBundleSync(), getTestRuntime())
      expect(result.deletedFiles).toBe(0)
      expect(sendMock).not.toHaveBeenCalled()
    })
  })
})
