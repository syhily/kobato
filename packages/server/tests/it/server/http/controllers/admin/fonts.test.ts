import type { FontRow } from '@kobato/db/sqlite/schema/font'

import { sqliteOf } from '@kobato/db/sqlite/database'
import { auditLog, setting } from '@kobato/db/sqlite/schema/config'
import { font } from '@kobato/db/sqlite/schema/font'
import { user } from '@kobato/db/sqlite/schema/user'
import { call } from '@orpc/server'
import { eq } from 'drizzle-orm'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { flushAuditLog } from '../../../../../../src/domains/audit/services/batcher'
import { __clearSectionChangeHandlersForTests } from '../../../../../../src/domains/settings/services/section-changes'
import { adminFontsRouter } from '../../../../../../src/http/controllers/admin/fonts.controller'
import { initAllBatchers, resetAllBatchers } from '../../../../../../src/infra/db/batcher-registry'
import {
  __resetStorageBackendsForTests,
  __setStorageBackendForTests,
} from '../../../../../../src/infra/storage/registry'
import { stagedUploadPath } from '../../../../../../src/infra/uploads/staged-uploads'
import { clearAllTables, getTestDatabaseHandle, getTestDb } from '../../../../../utils/integration-db'
import { makeMemoryBackend } from '../../../../../utils/memory-storage'
import { makeAuthedCtx, makePublicCtx } from '../../../../../utils/mock-ctx'
import {
  armStagedUploadsForTests,
  disarmStagedUploadsForTests,
  stagedFileExists,
  stageUploadForTests,
} from '../../../../../utils/staged-uploads'

const memory = makeMemoryBackend({ driver: 'local' })

const db = getTestDb()

const REAL_TTF = readFileSync(join(dirname(import.meta.filename), '../../../../../fixtures/fonts/Barlow-Regular.ttf'))

let uploadsRoot: string

beforeEach(async () => {
  __setStorageBackendForTests('local', memory.backend)
  __clearSectionChangeHandlersForTests()
  await clearAllTables(db)
  initAllBatchers(getTestDatabaseHandle())
  uploadsRoot = await armStagedUploadsForTests()
})

afterEach(async () => {
  __resetStorageBackendsForTests()
  memory.reset()
  await flushAuditLog()
  await resetAllBatchers()
  await disarmStagedUploadsForTests(uploadsRoot)
})

let seq = 0

async function seedFont(overrides: Partial<typeof font.$inferInsert> = {}): Promise<FontRow> {
  const hash = overrides.hash ?? `hash-${++seq}`
  const [row] = await sqliteOf(db)
    .insert(font)
    .values({
      familyName: 'Test Sans',
      sourceName: 'test-sans.ttf',
      hash,
      cssKey: `fonts/${hash}/result.css`,
      storageDriver: 'local',
      chunkCount: 3,
      totalBytes: 4096,
      etag: 'etag-1',
      ...overrides,
    })
    .returning()
  return row
}

async function seedAdmin(): Promise<number> {
  const [row] = await sqliteOf(db)
    .insert(user)
    .values({ name: 'Admin', email: `admin-${++seq}@example.com`, password: 'hashed', role: 'admin' })
    .returning({ id: user.id })
  return row.id
}

function adminCtx(userId: number) {
  return makeAuthedCtx({ userId: String(userId), role: 'admin', db })
}

describe('adminFontsRouter.list', () => {
  it('returns seeded fonts as DTOs', async () => {
    const admin = await seedAdmin()
    const seeded = await seedFont()

    const res = await call(adminFontsRouter.list, {}, { context: adminCtx(admin) })

    expect(res.fonts).toHaveLength(1)
    expect(res.fonts[0]).toMatchObject({
      id: seeded.id,
      familyName: seeded.familyName,
      hash: seeded.hash,
      storageDriver: 'local',
    })
    expect(typeof res.fonts[0]!.createdAt).toBe('string')
  })
})

describe('adminFontsRouter.delete', () => {
  it('returns the deleted DTO, removes the storage package, and records a font_deleted audit row', async () => {
    const admin = await seedAdmin()
    const seeded = await seedFont()
    const packageFiles = ['result.css', 'chunk-0.woff2', 'chunk-1.woff2', 'chunk-2.woff2']
    for (const name of packageFiles) {
      memory.store.set(`fonts/${seeded.hash}/${name}`, {
        body: Buffer.from(name),
        contentType: 'application/octet-stream',
      })
    }

    const res = await call(adminFontsRouter.delete, { fontId: seeded.id }, { context: adminCtx(admin) })

    expect(res.font.id).toBe(seeded.id)
    expect(res.font.familyName).toBe(seeded.familyName)
    const remaining = await sqliteOf(db).select().from(font).where(eq(font.id, seeded.id))
    expect(remaining).toHaveLength(0)

    const packageKeys = packageFiles.map((name) => `fonts/${seeded.hash}/${name}`)
    expect(memory.deletedKeys).toEqual(expect.arrayContaining(packageKeys))
    for (const key of packageKeys) {
      expect(memory.store.has(key)).toBe(false)
    }

    await flushAuditLog()
    const rows = await sqliteOf(db).select().from(auditLog).where(eq(auditLog.action, 'font_deleted'))
    expect(rows).toHaveLength(1)
    expect(rows[0]!.resourceType).toBe('font')
    expect(rows[0]!.resourceId).toBe(seeded.id)
    expect(rows[0]!.actorId).toBe(admin)
  })

  it('surfaces CONFLICT to the caller when a slot still references the font', async () => {
    const admin = await seedAdmin()
    const seeded = await seedFont()
    await call(adminFontsRouter.setSlot, { slot: 'global', fontIds: [seeded.id] }, { context: adminCtx(admin) })

    await expect(
      call(adminFontsRouter.delete, { fontId: seeded.id }, { context: adminCtx(admin) }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })
})

describe('adminFontsRouter.setSlot', () => {
  it('updates the fonts settings row and records a font_slot_updated audit row', async () => {
    const admin = await seedAdmin()
    const seeded = await seedFont()

    await call(adminFontsRouter.setSlot, { slot: 'post', fontIds: [seeded.id] }, { context: adminCtx(admin) })

    const settingsRows = await sqliteOf(db).select().from(setting).where(eq(setting.scope, 'blog.fonts'))
    expect(settingsRows[0]?.data).toMatchObject({ post: [seeded.id] })

    await flushAuditLog()
    const rows = await sqliteOf(db).select().from(auditLog).where(eq(auditLog.action, 'font_slot_updated'))
    expect(rows).toHaveLength(1)
    expect(rows[0]!.resourceType).toBe('font')
    expect(rows[0]!.resourceId).toBe('post')
  })
})

describe('adminFontsRouter — auth gate', () => {
  it('rejects unauthenticated and non-admin callers', async () => {
    await expect(call(adminFontsRouter.list, {}, { context: makePublicCtx({ db }) })).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    })
    await expect(
      call(adminFontsRouter.list, {}, { context: makeAuthedCtx({ role: 'visitor', db }) }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})

describe('adminFontsRouter.upload', () => {
  beforeEach(() => {
    __setStorageBackendForTests('s3', memory.backend)
  })

  it('slices the claimed package with the claimed familyName and sourceName, then removes the upload', async () => {
    const admin = await seedAdmin()
    const uploadId = await stageUploadForTests({
      scope: 'admin',
      ownerKey: String(admin),
      payload: {
        kind: 'font',
        familyName: 'Fira Code',
        file: { fileName: 'FiraCode-Regular.ttf', contentType: 'font/ttf', byteLength: REAL_TTF.length },
      },
      bytes: REAL_TTF,
    })

    const res = await call(adminFontsRouter.upload, { uploadId }, { context: adminCtx(admin) })

    expect(res.font.familyName).toBe('Fira Code')
    expect(res.font.sourceName).toBe('FiraCode-Regular.ttf')
    expect(res.font.totalBytes).toBeGreaterThan(0)
    expect(await stagedFileExists(stagedUploadPath(uploadId))).toBe(false)

    await flushAuditLog()
    const rows = await sqliteOf(db).select().from(auditLog).where(eq(auditLog.action, 'font_uploaded'))
    expect(rows).toHaveLength(1)
    expect(rows[0]!.details).toMatchObject({ familyName: 'Fira Code' })
  })

  it('refuses an author at the role gate before the claim and keeps the upload', async () => {
    const admin = await seedAdmin()
    const uploadId = await stageUploadForTests({
      scope: 'admin',
      ownerKey: String(admin),
      payload: {
        kind: 'font',
        familyName: 'Fira Code',
        file: { fileName: 'FiraCode-Regular.ttf', contentType: 'font/ttf', byteLength: REAL_TTF.length },
      },
      bytes: REAL_TTF,
    })

    await expect(
      call(
        adminFontsRouter.upload,
        { uploadId },
        { context: makeAuthedCtx({ userId: String(admin), role: 'author', db }) },
      ),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
      data: { descriptor: { messageKey: 'error.api.insufficientPermissions' } },
    })
    expect(await stagedFileExists(stagedUploadPath(uploadId))).toBe(true)
  })
})
