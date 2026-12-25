import type { BlogSession } from '@kobato/server/domains/identity/types'
import type { HandlerContext } from '@kobato/server/http/request-context'
import type { RestoreWorkflowPorts, StagedBackupDescriptor } from '@kobato/server/infra/runtime'

import { auditLog } from '@kobato/db/sqlite/schema/config'
import { oneTimeToken } from '@kobato/db/sqlite/schema/one-time-token'
import { user as userTable } from '@kobato/db/sqlite/schema/user'
import { drainAuditLog } from '@kobato/server/domains/audit/batcher'
import { EncryptedBackupPasswordRequired } from '@kobato/server/domains/backup/restore'
import { setupRouter } from '@kobato/server/http/controllers/account/setup.controller'
import { adminBackupRouter } from '@kobato/server/http/controllers/admin/backup.controller'
import { sha256 as setupTokenFingerprint } from '@kobato/server/infra/crypto/tokens'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { clearRateLimits } from '@kobato/server/infra/rate-limit'
import { createAppRuntime } from '@kobato/server/infra/runtime'
import { getProcessSettingsStore } from '@kobato/server/infra/settings-holder'
import { resetTaskQueues } from '@kobato/server/infra/task-queue-registry'
import { readStagedUpload } from '@kobato/server/infra/uploads/staged-uploads'
import { drainRuntimeTasks } from '@kobato/server/tests/utils/drain-tasks'
import { clearAllTables, getTestDb, getTestDatabaseHandle } from '@kobato/server/tests/utils/integration-db'
import { makeAuthedCtx, makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { makeSession } from '@kobato/server/tests/utils/session'
import {
  armStagedUploadsForTests,
  disarmStagedUploadsForTests,
  stageUploadForTests,
} from '@kobato/server/tests/utils/staged-uploads'
import { getTestRuntime } from '@kobato/server/tests/utils/test-runtime'
import { call } from '@orpc/server'
import { eq } from 'drizzle-orm'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

interface TestState {
  restorePhase: string
  stageCalls: Array<{ password?: string }>
  stagedResult: StagedBackupDescriptor
  stagedFailure: 'password-required' | 'invalid-file' | null
  withRestoreClaimCalls: number
  restoreFromStagedCalls: Array<{ staged: StagedBackupDescriptor; fileName: string }>
  claimOutcome: 'started' | 'busy'
  afterReopenDb: ReturnType<typeof getTestDatabaseHandle>['db']
}

const state: TestState = {
  restorePhase: 'idle',
  stageCalls: [],
  stagedResult: { dir: '', content: null, analytics: null, config: null },
  stagedFailure: null,
  withRestoreClaimCalls: 0,
  restoreFromStagedCalls: [],
  claimOutcome: 'started',
  afterReopenDb: getTestDatabaseHandle().db,
}

function resetState() {
  state.restorePhase = 'idle'
  state.stageCalls = []
  state.stagedResult = {
    dir: mkdtempSync(join(tmpdir(), 'kobato-fake-stage-')),
    content: 'fake-kobato.db',
    analytics: null,
    config: null,
  }
  state.stagedFailure = null
  state.stagedResult = {
    dir: mkdtempSync(join(tmpdir(), 'kobato-fake-stage-')),
    content: 'fake-kobato.db',
    analytics: null,
    config: null,
  }
  state.withRestoreClaimCalls = 0
  state.restoreFromStagedCalls = []
  state.claimOutcome = 'started'
  state.afterReopenDb = getTestDatabaseHandle().db
}

const fakeRestorePorts: RestoreWorkflowPorts = {
  peekRestoreJobPhase: () => ({ phase: state.restorePhase }),
  consumeRestoreJobReport: () => ({ phase: 'idle', startedAt: '' }),
  stageUploadedBackup: async (_file, options) => {
    state.stageCalls.push({ password: options.password })
    if (state.stagedFailure === 'password-required') {
      const dir = mkdtempSync(join(tmpdir(), 'kobato-restore-'))
      const uploadPath = join(dir, 'upload.bin')
      writeFileSync(uploadPath, 'encrypted')
      throw new EncryptedBackupPasswordRequired(dir, uploadPath)
    }
    if (state.stagedFailure === 'invalid-file') {
      throw new DomainError('BAD_REQUEST', descriptorFor('backup.error.invalidFileNoAdmin'))
    }
    return state.stagedResult
  },
  startRestoreFromStaged: async (staged, fileName, options) => {
    state.withRestoreClaimCalls += 1
    if (state.claimOutcome !== 'started') {
      return state.claimOutcome
    }
    await options.afterReopen?.(state.afterReopenDb ?? db, fileName)
    state.restoreFromStagedCalls.push({ staged, fileName })
    return 'started'
  },
  restoreSetupUploadedBackup: async (staged, fileName, afterReopen) => {
    state.withRestoreClaimCalls += 1
    if (state.claimOutcome !== 'started') {
      throw new DomainError('CONFLICT', descriptorFor('backup.error.restoreRunning'))
    }
    state.restoreFromStagedCalls.push({ staged, fileName })
    const targetDb = state.afterReopenDb ?? db
    await targetDb
      .insert(userTable)
      .values({ id: 1, name: 'Restored Admin', email: 'restored@test.local', password: 'hashed', role: 'admin' })
      .onConflictDoNothing()
    await afterReopen(targetDb)
    return { accepted: true }
  },
}

const restoreRuntime = createAppRuntime({
  handle: getTestRuntime().handle,
  settingsStore: getProcessSettingsStore(),
  integrations: { restore: fakeRestorePorts },
  jobDefinitions: [],
})

function verifiedSession(): BlogSession {
  return makeSession({
    setupTokenVerified: true,
    setupTokenVerifiedFor: setupTokenFingerprint('current-token'),
    csrfToken: 'valid-csrf',
  })
}

function setupContext(session: BlogSession): HandlerContext {
  return { ...makePublicCtx({ db, runtime: restoreRuntime }), session }
}

function adminContext(): HandlerContext {
  return makeAuthedCtx({ db, runtime: restoreRuntime })
}

async function seedAdmin(target: typeof db = db): Promise<number> {
  const rows = await target
    .insert(userTable)
    .values({
      name: 'Admin',
      email: `admin-${Math.random().toString(36).slice(2)}@example.com`,
      password: 'hashed',
      role: 'admin',
    })
    .returning({ id: userTable.id })
  return rows[0].id
}

async function seedLiveSetupToken(token: string): Promise<void> {
  await db.delete(oneTimeToken).where(eq(oneTimeToken.key, 'setup_token'))
  await db.insert(oneTimeToken).values({
    key: 'setup_token',
    payload: token,
    expiresAt: new Date(Date.now() + 60_000),
  })
}

let uploadsRoot: string

async function stageBackupUpload(kind: 'backup' | 'setupBackup', ownerKey: string, fileName: string): Promise<string> {
  const bytes = new Uint8Array([1, 2, 3, 4])
  return stageUploadForTests({
    scope: kind === 'backup' ? 'admin' : 'account-setup',
    ownerKey,
    payload: { kind, file: { fileName, contentType: 'application/octet-stream', byteLength: bytes.length } },
    bytes,
  })
}

const ADMIN_ID = '1'
const SETUP_SESSION_ID = 'test-session'

beforeEach(async () => {
  await clearAllTables(db)
  clearRateLimits()
  resetTaskQueues()
  resetState()
  uploadsRoot = await armStagedUploadsForTests()
})

afterEach(async () => {
  await disarmStagedUploadsForTests(uploadsRoot)
})

describe('admin.backup.uploadRestore (runtime-injected restore ports)', () => {
  it('returns 400 and never claims the slot when the staged backup fails the content check', async () => {
    state.stagedFailure = 'invalid-file'
    const uploadId = await stageBackupUpload('backup', ADMIN_ID, 'test.db')
    await expect(
      call(adminBackupRouter.uploadRestore, { uploadId }, { context: adminContext() }),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      data: { descriptor: { messageKey: 'backup.error.invalidFileNoAdmin' } },
    })
    expect(state.withRestoreClaimCalls).toBe(0)
    expect(await readStagedUpload(uploadId)).toBeNull()
  })

  it('answers 409 before claiming when a restore is already running and keeps the upload', async () => {
    state.restorePhase = 'restoring'
    const uploadId = await stageBackupUpload('backup', ADMIN_ID, 'test.sql')
    await expect(
      call(adminBackupRouter.uploadRestore, { uploadId }, { context: adminContext() }),
    ).rejects.toMatchObject({ code: 'CONFLICT', data: { descriptor: { messageKey: 'backup.error.restoreRunning' } } })
    expect(state.stageCalls).toHaveLength(0)
    expect(await readStagedUpload(uploadId)).not.toBeNull()
  })

  it('answers 409 when the restore machine turns busy after the claim and consumes the upload', async () => {
    state.claimOutcome = 'busy'
    const uploadId = await stageBackupUpload('backup', ADMIN_ID, 'test.sql')
    await expect(
      call(adminBackupRouter.uploadRestore, { uploadId }, { context: adminContext() }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })
})

describe('account.setup.restore (real setup token rows + injected restore ports)', () => {
  it('returns 403 when session is not verified', async () => {
    const uploadId = await stageBackupUpload('setupBackup', SETUP_SESSION_ID, 'test.sql')
    await expect(
      call(setupRouter.restore, { uploadId }, { context: setupContext(makeSession()) }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('returns 403 when the setup token is no longer live, clearing the stale flag', async () => {
    // no token row in DB -> liveSetupToken returns null
    const session = makeSession({ setupTokenVerified: true, setupTokenVerifiedFor: 'stale', csrfToken: 'valid-csrf' })
    const uploadId = await stageBackupUpload('setupBackup', session.id, 'test.sql')
    await expect(call(setupRouter.restore, { uploadId }, { context: setupContext(session) })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    expect(session.data.setupTokenVerified).toBeUndefined()
  })

  it('returns 403 when the live token differs from the verified fingerprint', async () => {
    await seedLiveSetupToken('current-token')
    const session = makeSession({
      setupTokenVerified: true,
      setupTokenVerifiedFor: 'stale-fingerprint',
      csrfToken: 'valid-csrf',
    })
    const uploadId = await stageBackupUpload('setupBackup', session.id, 'test.sql')
    await expect(call(setupRouter.restore, { uploadId }, { context: setupContext(session) })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
  })

  it('returns 409 when admin already exists', async () => {
    await seedAdmin()
    await seedLiveSetupToken('current-token')
    const uploadId = await stageBackupUpload('setupBackup', SETUP_SESSION_ID, 'test.sql')
    await expect(
      call(setupRouter.restore, { uploadId }, { context: setupContext(verifiedSession()) }),
    ).rejects.toMatchObject({ code: 'CONFLICT', data: { descriptor: { messageKey: 'backup.error.siteInstalled' } } })
  })

  it('accepts restore and persists a real setup_restored audit event once the swapped database has an admin', async () => {
    await seedLiveSetupToken('current-token')
    const uploadId = await stageBackupUpload('setupBackup', SETUP_SESSION_ID, 'test.db.tar.gz')
    const result = await call(setupRouter.restore, { uploadId }, { context: setupContext(verifiedSession()) })
    expect(result).toEqual({ accepted: true })
    expect(state.restoreFromStagedCalls.map((c) => c.fileName)).toContain('test.db.tar.gz')
    await drainAuditLog()
    await drainRuntimeTasks()
    const audits = await db.select().from(auditLog)
    expect(audits.some((a) => a.action === 'setup_restored' && a.actorId === 1)).toBe(true)
  })

  it('passes the password through to staging', async () => {
    await seedLiveSetupToken('current-token')
    const uploadId = await stageBackupUpload('setupBackup', SETUP_SESSION_ID, 'backup.db.tar.gz.enc')
    const result = await call(
      setupRouter.restore,
      { uploadId, password: 'open-sesame' },
      { context: setupContext(verifiedSession()) },
    )
    expect(result).toEqual({ accepted: true })
    expect(state.stageCalls.at(-1)?.password).toBe('open-sesame')
  })

  it('skips the audit when the swapped file has no admin row', async () => {
    await seedLiveSetupToken('current-token')
    const uploadId = await stageBackupUpload('setupBackup', SETUP_SESSION_ID, 'test.db.tar.gz')
    const result = await call(setupRouter.restore, { uploadId }, { context: setupContext(verifiedSession()) })
    expect(result).toEqual({ accepted: true })
    expect(await db.select().from(auditLog)).toHaveLength(0)
  })
})
