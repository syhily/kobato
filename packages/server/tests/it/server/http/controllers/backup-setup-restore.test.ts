import type { Database } from '@kobato/db/sqlite/database'

import { databaseOf, sqliteOf } from '@kobato/db/sqlite/database'
import { user as userTable } from '@kobato/db/sqlite/schema/user'
import { call } from '@orpc/server'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { BlogSession } from '../../../../../src/domains/auth/session-storage'
import type { HandlerContext } from '../../../../../src/http/request-context'

import { setupTokenFingerprint } from '../../../../../src/domains/auth/setup-token'
import { setupRouter } from '../../../../../src/http/controllers/account/setup.controller'
import { adminBackupRouter } from '../../../../../src/http/controllers/admin/backup.controller'
import { __resetRateLimitsForTests } from '../../../../../src/infra/rate-limit'
import { readStagedUpload } from '../../../../../src/infra/uploads/staged-uploads'
import { clearAllTables, createTestDatabaseFile, getTestDb } from '../../../../utils/integration-db'
import { makeAuthedCtx, makePublicCtx } from '../../../../utils/mock-ctx'
import { makeSession } from '../../../../utils/session'
import {
  armStagedUploadsForTests,
  disarmStagedUploadsForTests,
  stageUploadForTests,
} from '../../../../utils/staged-uploads'

const mockIsSetupTokenActive = vi.fn<(db: Database) => Promise<boolean>>()
const mockLiveSetupToken = vi.fn<() => Promise<string | null>>()
const mockRestoreFromStagedBackup =
  vi.fn<(typeof import('../../../../../src/domains/backup/services/restore'))['restoreFromStagedBackup']>()
const mockAssertStagedBackupContainsAdmin =
  vi.fn<(typeof import('../../../../../src/domains/backup/services/restore'))['assertStagedBackupContainsAdmin']>()
const mockStageBackup = vi.fn<(typeof import('../../../../../src/domains/backup/services/restore'))['stageBackup']>()
const mockStartRestoreJob =
  vi.fn<
    (
      restoreFn: () => Promise<import('../../../../../src/domains/backup/restore-machine').RestoreChainResult>,
      afterReopenFn?: (db: Database) => Promise<void>,
    ) => Promise<void>
  >()
const mockWithRestoreClaim =
  vi.fn<(typeof import('../../../../../src/domains/backup/restore-machine'))['withRestoreClaim']>()
const mockPeekRestoreJobPhase =
  vi.fn<(typeof import('../../../../../src/domains/backup/restore-machine'))['peekRestoreJobPhase']>()
const mockRecordAuditEvent =
  vi.fn<(typeof import('../../../../../src/domains/audit/services/record'))['recordAuditEvent']>()

vi.mock(import('../../../../../src/domains/auth/setup-token'), async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../../src/domains/auth/setup-token')>()
  return {
    ...actual,
    isSetupTokenActive: (...args: Parameters<typeof mockIsSetupTokenActive>) => mockIsSetupTokenActive(...args),
    liveSetupToken: () => mockLiveSetupToken(),
  }
})

vi.mock('../../../../../src/domains/backup/services/restore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../../src/domains/backup/services/restore')>()
  return {
    ...actual,
    stageBackup: (...args: Parameters<typeof mockStageBackup>) => mockStageBackup(...args),
    restoreFromStagedBackup: (...args: Parameters<typeof mockRestoreFromStagedBackup>) =>
      mockRestoreFromStagedBackup(...args),
    assertStagedBackupContainsAdmin: (...args: Parameters<typeof mockAssertStagedBackupContainsAdmin>) =>
      mockAssertStagedBackupContainsAdmin(...args),
    sweepStaleRestoreDirs: vi.fn(async () => undefined),
    cleanupPreRestoreFiles: vi.fn(async () => undefined),
    recoverPreRestoreFiles: vi.fn(async () => undefined),
  }
})

vi.mock('../../../../../src/domains/backup/restore-machine', () => ({
  startRestoreJob: (...args: Parameters<typeof mockStartRestoreJob>) => mockStartRestoreJob(...args),
  withRestoreClaim: (...args: Parameters<typeof mockWithRestoreClaim>) => mockWithRestoreClaim(...args),
  peekRestoreJobPhase: (...args: Parameters<typeof mockPeekRestoreJobPhase>) => mockPeekRestoreJobPhase(...args),
  wireRestoreMachine: () => undefined,
  consumeRestoreJobReport: () => ({ phase: 'idle', startedAt: '' }),
}))

vi.mock('../../../../../src/domains/audit/services/record', () => ({
  recordAuditEvent: (...args: Parameters<typeof mockRecordAuditEvent>) => mockRecordAuditEvent(...args),
  recordAuditEventFromContext: vi.fn(),
}))

const db = getTestDb()

function verifiedSession(): BlogSession {
  return makeSession({
    setupTokenVerified: true,
    setupTokenVerifiedFor: setupTokenFingerprint('current-token'),
    csrfToken: 'valid-csrf',
  })
}

function setupContext(session: ReturnType<typeof makeSession>): HandlerContext {
  return { ...makePublicCtx({ db }), session }
}

function adminContext(): HandlerContext {
  return makeAuthedCtx({ db })
}

async function seedAdmin(target: Database = db): Promise<number> {
  const rows = await sqliteOf(target)
    .insert(userTable)
    .values({
      name: 'Admin',
      email: `admin-${Math.random().toString(36).slice(2)}@example.com`,
      password: 'hashed',
      role: 'admin',
    })
    .returning({ id: userTable.id })
  return rows[0]!.id
}

async function makePasswordRequiredError(dir: string): Promise<Error> {
  const restoreModule = await import('../../../../../src/domains/backup/services/restore')
  const uploadPath = join(dir, 'upload.bin')
  writeFileSync(uploadPath, 'raw-encrypted-bytes')
  return new restoreModule.EncryptedBackupPasswordRequired(dir, uploadPath)
}

let uploadsRoot: string

async function stageBackupUpload(kind: 'backup' | 'setupBackup', ownerKey: string, fileName: string): Promise<string> {
  const bytes = new Uint8Array([1, 2, 3, 4])
  return stageUploadForTests({
    scope: kind === 'backup' ? 'admin' : 'account-setup',
    ownerKey,
    payload: {
      kind,
      file: { fileName, contentType: 'application/octet-stream', byteLength: bytes.length },
    },
    bytes,
  })
}

const ADMIN_ID = '1'
const SETUP_SESSION_ID = 'test-session'

beforeEach(async () => {
  vi.clearAllMocks()
  await clearAllTables(db)
  __resetRateLimitsForTests()
  uploadsRoot = await armStagedUploadsForTests()
  mockIsSetupTokenActive.mockResolvedValue(true)
  mockAssertStagedBackupContainsAdmin.mockResolvedValue(undefined)
  mockRestoreFromStagedBackup.mockResolvedValue({ configApplied: false })
  mockStageBackup.mockResolvedValue({
    dir: '/tmp/fake-staged',
    content: '/tmp/fake-staged/kobato.db',
    analytics: null,
    config: null,
  })
  mockPeekRestoreJobPhase.mockReturnValue({ phase: 'idle', startedAt: '' })
  mockWithRestoreClaim.mockImplementation(async (prepare) => {
    const job = await prepare()
    if (job === null) {
      return 'declined'
    }
    await mockStartRestoreJob(job.restoreFn, job.afterReopenFn)
    return 'started'
  })
  mockStartRestoreJob.mockImplementation(async (fn, afterReopenFn) => {
    await fn()
    await afterReopenFn?.(db)
  })
})

afterEach(async () => {
  await disarmStagedUploadsForTests(uploadsRoot)
})

describe('admin.backup.uploadRestore', () => {
  it('returns 400 and never claims the slot when the staged backup fails the content check', async () => {
    mockAssertStagedBackupContainsAdmin.mockRejectedValueOnce(new Error('file is not a database'))
    const uploadId = await stageBackupUpload('backup', ADMIN_ID, 'test.db')
    await expect(
      call(adminBackupRouter.uploadRestore, { uploadId }, { context: adminContext() }),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      data: { descriptor: { messageKey: 'backup.error.invalidFileNoAdmin' } },
    })
    expect(mockWithRestoreClaim).not.toHaveBeenCalled()
    expect(mockStartRestoreJob).not.toHaveBeenCalled()
    expect(await readStagedUpload(uploadId)).toBeNull()
  })

  it('skips the content check for analytics-only uploads', async () => {
    mockStageBackup.mockResolvedValue({
      dir: '/tmp/fake-staged',
      content: null,
      analytics: '/tmp/a.duckdb',
      config: null,
    })
    const uploadId = await stageBackupUpload('backup', ADMIN_ID, 'analytics.duckdb')
    const result = await call(adminBackupRouter.uploadRestore, { uploadId }, { context: adminContext() })
    expect(result).toEqual({ accepted: true })
    expect(mockAssertStagedBackupContainsAdmin).not.toHaveBeenCalled()
  })

  it('answers 409 before claiming when a restore is already running and keeps the upload', async () => {
    mockPeekRestoreJobPhase.mockReturnValue({ phase: 'restoring', startedAt: new Date().toISOString() })
    const uploadId = await stageBackupUpload('backup', ADMIN_ID, 'test.sql')
    await expect(
      call(adminBackupRouter.uploadRestore, { uploadId }, { context: adminContext() }),
    ).rejects.toMatchObject({ code: 'CONFLICT', data: { descriptor: { messageKey: 'backup.error.restoreRunning' } } })
    expect(mockStageBackup).not.toHaveBeenCalled()
    expect(mockWithRestoreClaim).not.toHaveBeenCalled()
    const record = await readStagedUpload(uploadId)
    expect(record).not.toBeNull()
    expect(record!.size).toBe(record!.payload.file.byteLength)
  })

  it('answers 409 when the restore machine turns busy after the claim and consumes the upload', async () => {
    mockWithRestoreClaim.mockResolvedValueOnce('busy')
    const uploadId = await stageBackupUpload('backup', ADMIN_ID, 'test.sql')
    await expect(
      call(adminBackupRouter.uploadRestore, { uploadId }, { context: adminContext() }),
    ).rejects.toMatchObject({ code: 'CONFLICT', data: { descriptor: { messageKey: 'backup.error.restoreRunning' } } })
    expect(await readStagedUpload(uploadId)).toBeNull()
  })

  it('parks an encrypted upload and never claims the restore slot', async () => {
    const parkedDir = mkdtempSync(join(tmpdir(), 'kobato-restore-'))
    mockStageBackup.mockRejectedValueOnce(await makePasswordRequiredError(parkedDir))
    const uploadId = await stageBackupUpload('backup', ADMIN_ID, 'backup.db.tar.gz.enc')
    const result = await call(adminBackupRouter.uploadRestore, { uploadId }, { context: adminContext() })
    expect(result).toMatchObject({ encrypted: true })
    expect(mockWithRestoreClaim).not.toHaveBeenCalled()
    expect(await readStagedUpload(uploadId)).toBeNull()

    const { peekEncryptedUpload, resetPendingEncryptedUploads } =
      await import('../../../../../src/domains/backup/pending-uploads')
    try {
      if ('token' in result) {
        expect(peekEncryptedUpload(result.token)).not.toBeNull()
      }
    } finally {
      resetPendingEncryptedUploads()
      rmSync(parkedDir, { recursive: true, force: true })
    }
  })
})

describe('account.setup.restore', () => {
  it('returns 403 when session is not verified', async () => {
    const uploadId = await stageBackupUpload('setupBackup', SETUP_SESSION_ID, 'test.sql')
    await expect(
      call(setupRouter.restore, { uploadId }, { context: setupContext(makeSession()) }),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
      data: { descriptor: { messageKey: 'backup.error.setupTokenIncomplete' } },
    })
  })

  it('returns 403 when the setup token is no longer live, clearing the stale flag', async () => {
    mockLiveSetupToken.mockResolvedValue(null)
    const session = makeSession({ setupTokenVerified: true, setupTokenVerifiedFor: 'stale', csrfToken: 'valid-csrf' })
    const uploadId = await stageBackupUpload('setupBackup', session.id, 'test.sql')
    await expect(call(setupRouter.restore, { uploadId }, { context: setupContext(session) })).rejects.toMatchObject({
      code: 'FORBIDDEN',
      data: { descriptor: { messageKey: 'auth.setup.error.tokenExpired' } },
    })
    expect(session.data.setupTokenVerified).toBeUndefined()
  })

  it('returns 403 when the live token differs from the verified fingerprint', async () => {
    mockLiveSetupToken.mockResolvedValue('current-token')
    const session = makeSession({
      setupTokenVerified: true,
      setupTokenVerifiedFor: 'stale-fingerprint',
      csrfToken: 'valid-csrf',
    })
    const uploadId = await stageBackupUpload('setupBackup', session.id, 'test.sql')
    await expect(call(setupRouter.restore, { uploadId }, { context: setupContext(session) })).rejects.toMatchObject({
      code: 'FORBIDDEN',
      data: { descriptor: { messageKey: 'auth.setup.error.tokenExpired' } },
    })
    expect(session.data.setupTokenVerified).toBeUndefined()
  })

  it('returns 409 when admin already exists', async () => {
    await seedAdmin()
    const uploadId = await stageBackupUpload('setupBackup', SETUP_SESSION_ID, 'test.sql')
    await expect(
      call(setupRouter.restore, { uploadId }, { context: setupContext(verifiedSession()) }),
    ).rejects.toMatchObject({ code: 'CONFLICT', data: { descriptor: { messageKey: 'backup.error.siteInstalled' } } })
  })

  it('accepts restore and applies content only with the claimed file name', async () => {
    const restored = createTestDatabaseFile()
    const adminId = await seedAdmin(databaseOf(restored))
    mockLiveSetupToken.mockResolvedValue('current-token')
    mockStartRestoreJob.mockImplementation(async (fn, afterReopenFn) => {
      await fn()
      await afterReopenFn?.(databaseOf(restored))
    })
    const uploadId = await stageBackupUpload('setupBackup', SETUP_SESSION_ID, 'test.db.tar.gz')
    const result = await call(
      setupRouter.restore,
      { uploadId },
      {
        context: setupContext(verifiedSession()),
      },
    )
    expect(result).toEqual({ accepted: true })
    expect(mockRestoreFromStagedBackup).toHaveBeenCalledOnce()
    const staged = mockRestoreFromStagedBackup.mock.calls[0]![0]
    expect(staged.dir).toEqual(expect.any(String))
    expect(mockRestoreFromStagedBackup.mock.calls[0]![1]).toBe('test.db.tar.gz')
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'setup_restored',
        resourceType: 'backup',
        resourceId: 'test.db.tar.gz',
        actorId: adminId,
        actorRole: 'admin',
      }),
    )
  })

  it('skips the audit when the swapped file has no admin row', async () => {
    const uploadId = await stageBackupUpload('setupBackup', SETUP_SESSION_ID, 'test.db.tar.gz')
    const result = await call(setupRouter.restore, { uploadId }, { context: setupContext(verifiedSession()) })
    expect(result).toEqual({ accepted: true })
    expect(mockRecordAuditEvent).not.toHaveBeenCalled()
  })

  it('answers 409 before claiming when a restore is already running and keeps the upload', async () => {
    mockPeekRestoreJobPhase.mockReturnValue({ phase: 'restoring', startedAt: new Date().toISOString() })
    const uploadId = await stageBackupUpload('setupBackup', SETUP_SESSION_ID, 'test.sql')
    await expect(
      call(setupRouter.restore, { uploadId }, { context: setupContext(verifiedSession()) }),
    ).rejects.toMatchObject({ code: 'CONFLICT', data: { descriptor: { messageKey: 'backup.error.restoreRunning' } } })
    expect(mockStageBackup).not.toHaveBeenCalled()
    expect(mockWithRestoreClaim).not.toHaveBeenCalled()
    const record = await readStagedUpload(uploadId)
    expect(record).not.toBeNull()
    expect(record!.size).toBe(record!.payload.file.byteLength)
  })

  it('answers 409 when the restore machine turns busy after the claim and consumes the upload', async () => {
    mockWithRestoreClaim.mockResolvedValueOnce('busy')
    const uploadId = await stageBackupUpload('setupBackup', SETUP_SESSION_ID, 'test.sql')
    await expect(
      call(setupRouter.restore, { uploadId }, { context: setupContext(verifiedSession()) }),
    ).rejects.toMatchObject({ code: 'CONFLICT', data: { descriptor: { messageKey: 'backup.error.restoreRunning' } } })
    expect(await readStagedUpload(uploadId)).toBeNull()
  })

  it('rejects encrypted upload without password and sweeps the staged dir', async () => {
    const stagedDir = mkdtempSync(join(tmpdir(), 'kobato-restore-'))
    mockStageBackup.mockRejectedValueOnce(await makePasswordRequiredError(stagedDir))
    const uploadId = await stageBackupUpload('setupBackup', SETUP_SESSION_ID, 'backup.db.tar.gz.enc')
    await expect(
      call(setupRouter.restore, { uploadId }, { context: setupContext(verifiedSession()) }),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      data: { descriptor: { messageKey: 'backup.error.passwordMissingUpload' } },
    })
    expect(existsSync(stagedDir)).toBe(false)
    expect(await readStagedUpload(uploadId)).toBeNull()
  })

  it('passes the password through to staging', async () => {
    const uploadId = await stageBackupUpload('setupBackup', SETUP_SESSION_ID, 'backup.db.tar.gz.enc')
    const result = await call(
      setupRouter.restore,
      { uploadId, password: 'open-sesame' },
      { context: setupContext(verifiedSession()) },
    )
    expect(result).toEqual({ accepted: true })
    expect(mockStageBackup).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ password: 'open-sesame' }),
    )
  })
})
