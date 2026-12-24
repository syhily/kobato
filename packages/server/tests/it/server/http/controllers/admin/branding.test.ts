import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { sqliteOf } from '@kobato/db/sqlite/database'
import { upsertSetting } from '@kobato/db/sqlite/operations/system/setting'
import { auditLog } from '@kobato/db/sqlite/schema/config'
import { user } from '@kobato/db/sqlite/schema/user'
import { call, ORPCError } from '@orpc/server'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { flushAuditLog } from '../../../../../../src/domains/audit/services/batcher'
import { adminBrandingRouter } from '../../../../../../src/http/controllers/admin/branding.controller'
import { initAllBatchers, resetAllBatchers } from '../../../../../../src/infra/db/batcher-registry'
import {
  __resetStorageBackendsForTests,
  __setStorageBackendForTests,
} from '../../../../../../src/infra/storage/registry'
import { stagedUploadPath } from '../../../../../../src/infra/uploads/staged-uploads'
import { clearAllTables, getTestDatabaseHandle, getTestDb } from '../../../../../utils/integration-db'
import { makeMemoryBackend } from '../../../../../utils/memory-storage'
import { makeAuthedCtx } from '../../../../../utils/mock-ctx'
import {
  armStagedUploadsForTests,
  disarmStagedUploadsForTests,
  stagedFileExists,
  stageUploadForTests,
} from '../../../../../utils/staged-uploads'

const mem = makeMemoryBackend()
const db = getTestDb()
const ASSETS_SCOPE = SECTION_REGISTRY.assets.scope

let uploadsRoot: string

function seedAssetsRow(): void {
  const base = {
    asset: { host: 'cdn.example.com', scheme: 'https' },
    storage: {
      enabled: true,
      endpoint: 'https://s3.example.com',
      region: 'auto',
      bucket: 'b',
      accessKeyId: 'k',
      secretAccessKey: 's',
      forcePathStyle: false,
      urlTemplate: '',
    },
    upload: { maxBytes: 8 * 1024 * 1024, jpegQuality: 82 },
  }
  upsertSetting(db, base, null, ASSETS_SCOPE)
}

async function seedAdmin(): Promise<number> {
  const [row] = await sqliteOf(db)
    .insert(user)
    .values({ name: 'Admin', email: 'admin@example.com', password: 'hashed', role: 'admin' })
    .returning({ id: user.id })
  return row.id
}

beforeEach(async () => {
  __setStorageBackendForTests('s3', mem.backend)
  initAllBatchers(getTestDatabaseHandle())
  await clearAllTables(db)
  seedAssetsRow()
  uploadsRoot = await armStagedUploadsForTests()
})

afterEach(async () => {
  await flushAuditLog()
  await resetAllBatchers()
  __resetStorageBackendsForTests()
  mem.reset()
  await disarmStagedUploadsForTests(uploadsRoot)
})

describe('adminBrandingRouter.clear', () => {
  it('clears a valid slot, audits branding_cleared, and answers the cleared slot', async () => {
    const admin = await seedAdmin()
    const res = await call(adminBrandingRouter.clear, { slot: 'logoSvg' }, { context: makeAuthedCtx({ db }) })
    expect(res).toEqual({ slot: 'logoSvg', success: true })

    await flushAuditLog()
    const rows = await sqliteOf(db).select().from(auditLog).where(eq(auditLog.action, 'branding_cleared'))
    expect(rows).toHaveLength(1)
    expect(rows[0].resourceType).toBe('branding')
    expect(rows[0].resourceId).toBe('logoSvg')
    expect(rows[0].actorId).toBe(admin)
  })

  it('rejects an unknown slot as 400 branding.error.unknownSlot without auditing', async () => {
    await seedAdmin()
    await expect(
      call(adminBrandingRouter.clear, { slot: 'nope' }, { context: makeAuthedCtx({ db }) }),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      data: { descriptor: { messageKey: 'branding.error.unknownSlot' } },
    })

    await flushAuditLog()
    const rows = await sqliteOf(db).select().from(auditLog).where(eq(auditLog.action, 'branding_cleared'))
    expect(rows).toHaveLength(0)
  })

  it('is admin-only — an author is FORBIDDEN', async () => {
    await seedAdmin()
    await expect(
      call(adminBrandingRouter.clear, { slot: 'logoSvg' }, { context: makeAuthedCtx({ role: 'author', db }) }),
    ).rejects.toBeInstanceOf(ORPCError)
  })
})

describe('adminBrandingRouter.upload', () => {
  const SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#123456"/></svg>'

  async function stageBrandingUpload(slot: string, bytes: Uint8Array): Promise<string> {
    return stageUploadForTests({
      scope: 'admin',
      ownerKey: '1',
      payload: {
        kind: 'branding',
        slot,
        file: { fileName: 'favicon.svg', contentType: 'image/svg+xml', byteLength: bytes.length },
      },
      bytes,
    })
  }

  it('uploads the claimed bytes into the claimed slot and audits branding_uploaded', async () => {
    await seedAdmin()
    const uploadId = await stageBrandingUpload('faviconSvg', Buffer.from(SVG, 'utf8'))

    const res = await call(adminBrandingRouter.upload, { uploadId }, { context: makeAuthedCtx({ db }) })

    expect(res.slot).toBe('faviconSvg')
    expect(res.ref.contentType).toBe('image/svg+xml')
    expect(res.ref.size).toBe(SVG.length)
    const stored = [...mem.store.values()]
    expect(stored.some((entry) => entry.body.equals(Buffer.from(SVG, 'utf8')))).toBe(true)
    expect(await stagedFileExists(stagedUploadPath(uploadId))).toBe(false)

    await flushAuditLog()
    const rows = await sqliteOf(db).select().from(auditLog).where(eq(auditLog.action, 'branding_uploaded'))
    expect(rows).toHaveLength(1)
    expect(rows[0]!.resourceId).toBe('faviconSvg')
  })

  it('rejects an unknown slot from the claimed payload and keeps the upload', async () => {
    await seedAdmin()
    const uploadId = await stageBrandingUpload('nope', Buffer.from(SVG, 'utf8'))

    await expect(
      call(adminBrandingRouter.upload, { uploadId }, { context: makeAuthedCtx({ db }) }),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      data: { descriptor: { messageKey: 'branding.error.unknownSlot' } },
    })
    expect(mem.store.size).toBe(0)
    expect(await stagedFileExists(stagedUploadPath(uploadId))).toBe(true)
  })
})
