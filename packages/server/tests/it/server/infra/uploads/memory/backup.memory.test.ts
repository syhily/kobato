import { BACKUP_FILE_MAX_BYTES } from '@kobato/api/contracts/account/setup'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { closeDatabase, databaseOf, sqliteOf } from '@kobato/db/sqlite/database'
import { user as userTable } from '@kobato/db/sqlite/schema/user'
import { peekRestoreJobPhase } from '@kobato/server/domains/backup/restore-machine'
import { RESTORE_TEMP_PREFIX } from '@kobato/server/domains/backup/services/restore'
import { createTarReadStream, tarPaddingSize } from '@kobato/server/domains/backup/services/tar'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { descriptorFor } from '@kobato/server/infra/http/errors'
import { readStagedUpload } from '@kobato/server/infra/uploads/staged-uploads'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import {
  clearAllTables,
  createTestDatabaseFile,
  getTestDatabaseHandle,
  getTestDb,
} from '@kobato/server/tests/utils/integration-db'
import {
  ensureGcExposed,
  memoryLine,
  mib,
  peakMemoryWhile,
  settledBaseline,
  writeLine,
} from '@kobato/server/tests/utils/memory-probe'
import { simulateUpload } from '@kobato/server/tests/utils/simulate-upload'
import { armStagedUploadsForTests, disarmStagedUploadsForTests, MIB } from '@kobato/server/tests/utils/staged-uploads'
import {
  pollUntil,
  seedAdminSession,
  startTusListener,
  type TusListener,
  type UploadTicket,
} from '@kobato/server/tests/utils/tus-harness'
import { createWriteStream } from 'node:fs'
import { mkdtemp, open, readdir, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

const collect = ensureGcExposed()

const BUDGET_BYTES = 64 * MIB
const SENSITIVITY_SLACK_BYTES = 16 * MIB
const TOTAL_BYTES = 320 * MIB
const WARM_PAD_BYTES = MIB
const BLOCK_BYTES = 4 * MIB
const CONTENT_ENTRY_NAME = 'kobato.db'
const PAD_ENTRY_NAME = 'pad.bin'

let db = getTestDb()

let listener: TusListener
let baseUrl: string
let uploadsRoot: string
let auth: { cookie: string; csrf: string; userId: string }
let fixturesDir: string
let contentDbBytes = 0
let warmTarPath = ''
let warmTarBytes = 0
let bigTarPath = ''
let bigTarBytes = 0

beforeAll(async () => {
  listener = await startTusListener()
  baseUrl = listener.baseUrl
  fixturesDir = await mkdtemp(join(tmpdir(), 'kobato-memory-backup-'))

  const handle = createTestDatabaseFile()
  await sqliteOf(databaseOf(handle))
    .insert(userTable)
    .values({
      name: 'Admin',
      email: `admin-${crypto.randomUUID()}@example.com`,
      password: 'not-a-real-hash',
      role: 'admin',
    })
  const contentDbPath = handle.path
  closeDatabase(handle)
  const contentDbInfo = await stat(contentDbPath)
  contentDbBytes = contentDbInfo.size

  const contentPadding = tarPaddingSize(contentDbBytes)
  const warmPadPath = join(fixturesDir, 'warm-pad.bin')
  const bigPadPath = join(fixturesDir, 'pad.bin')
  await writeZeroFile(warmPadPath, WARM_PAD_BYTES)
  await writeZeroFile(bigPadPath, TOTAL_BYTES - 2048 - contentDbBytes - contentPadding)
  warmTarPath = join(fixturesDir, 'warm.tar')
  await buildTar(warmTarPath, contentDbPath, warmPadPath, WARM_PAD_BYTES)
  const warmTarInfo = await stat(warmTarPath)
  warmTarBytes = warmTarInfo.size
  bigTarPath = join(fixturesDir, 'backup.tar')
  await buildTar(bigTarPath, contentDbPath, bigPadPath, TOTAL_BYTES - 2048 - contentDbBytes - contentPadding)
  const bigTarInfo = await stat(bigTarPath)
  bigTarBytes = bigTarInfo.size
  writeLine(
    `memory spec kind=backup size=${mib(TOTAL_BYTES)} contentDb=${contentDbBytes} max=${mib(BACKUP_FILE_MAX_BYTES)} budget=${mib(BUDGET_BYTES)} pid=${process.pid}`,
  )
})

afterAll(async () => {
  await listener.close()
  await rm(fixturesDir, { recursive: true, force: true })
})

beforeEach(async () => {
  await clearAllTables(db)
  initAllBatchers(getTestDatabaseHandle())
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  uploadsRoot = await armStagedUploadsForTests({ fakeTimers: false })
  auth = await seedAdminSession(db, 'backup-memory-csrf')
})

afterEach(async () => {
  try {
    await waitRestoreSettled()
  } catch {}
  await resetAllBatchers()
  await disarmStagedUploadsForTests(uploadsRoot)
})

async function writeZeroFile(target: string, size: number): Promise<void> {
  const handle = await open(target, 'w')
  try {
    const block = Buffer.alloc(Math.min(BLOCK_BYTES, size))
    let written = 0
    while (written < size) {
      const chunk = Math.min(block.length, size - written)
      await handle.write(block, 0, chunk, written)
      written += chunk
    }
  } finally {
    await handle.close()
  }
}

async function buildTar(target: string, contentDbPath: string, padPath: string, padBytes: number): Promise<void> {
  await pipeline(
    createTarReadStream([
      { name: CONTENT_ENTRY_NAME, path: contentDbPath, size: contentDbBytes },
      { name: PAD_ENTRY_NAME, path: padPath, size: padBytes },
    ]),
    createWriteStream(target),
  )
}

async function createBackupTicket(fileName: string, byteLength: number): Promise<UploadTicket> {
  const res = await fetch(`${baseUrl}/rpc/admin/uploads/create`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    body: JSON.stringify({
      json: { kind: 'backup', file: { fileName, contentType: 'application/x-tar', byteLength } },
    }),
  })
  expect(res.status).toBe(200)
  return unsafeCast<{ json: UploadTicket }>(await res.json()).json
}

async function completeBackupUpload(uploadId: string): Promise<Response> {
  return fetch(`${baseUrl}/rpc/admin/backup/uploadRestore`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    body: JSON.stringify({ json: { uploadId } }),
  })
}

async function waitRestoreSettled(): Promise<void> {
  await pollUntil(
    () => {
      const { phase } = peekRestoreJobPhase()
      return phase !== 'draining' && phase !== 'restoring'
    },
    { timeoutMs: 60_000, intervalMs: 25 },
  )
}

async function existingRestoreDirNames(): Promise<Set<string>> {
  const entries = await readdir(tmpdir(), { withFileTypes: true })
  const restoreDirs = entries.filter((entry) => entry.isDirectory() && entry.name.startsWith(RESTORE_TEMP_PREFIX))
  return new Set(restoreDirs.map((entry) => entry.name))
}

describe('backup upload memory', () => {
  it('keeps a 320 MiB backup transfer and its streamed completion at the flat budget', async () => {
    expect(warmTarBytes).toBe(2048 + contentDbBytes + tarPaddingSize(contentDbBytes) + WARM_PAD_BYTES)
    expect(bigTarBytes).toBe(TOTAL_BYTES)
    const preWarmupRestoreDirNames = await existingRestoreDirNames()
    const warmupTicket = await createBackupTicket('warm.tar', warmTarBytes)
    await simulateUpload(baseUrl, auth, warmupTicket, warmTarPath, warmTarBytes)
    const warmed = await completeBackupUpload(warmupTicket.id)
    expect(warmed.status).toBe(200)
    expect(await warmed.json()).toEqual({ json: { accepted: true } })
    await waitRestoreSettled()
    db = getTestDb()
    await clearAllTables(db)
    initAllBatchers(getTestDatabaseHandle())
    auth = await seedAdminSession(db, 'backup-memory-csrf')

    const sensitivityBaseline = await settledBaseline()
    let retainedTar: Buffer | undefined
    const sensitivity = await peakMemoryWhile(async () => {
      const buffer = await readFile(bigTarPath)
      retainedTar = buffer
      expect(buffer.length).toBe(TOTAL_BYTES)
    })
    const extraLiveSensitivity = sensitivity.peakLive - sensitivityBaseline.liveBytes
    const extraRssSensitivity = sensitivity.peakRss - sensitivityBaseline.rssBytes
    writeLine(
      memoryLine({
        kind: 'backup',
        phase: 'sensitivity',
        fileBytes: TOTAL_BYTES,
        baseline: sensitivityBaseline,
        peakLive: sensitivity.peakLive,
        peakRss: sensitivity.peakRss,
        wallMs: sensitivity.wallMs,
      }),
    )
    expect(extraLiveSensitivity).toBeGreaterThanOrEqual(TOTAL_BYTES - SENSITIVITY_SLACK_BYTES)
    expect(extraRssSensitivity).toBeGreaterThanOrEqual(TOTAL_BYTES - SENSITIVITY_SLACK_BYTES)
    expect(retainedTar?.length).toBe(TOTAL_BYTES)
    retainedTar = undefined
    collect()

    const transferBaseline = await settledBaseline()
    const ticket = await createBackupTicket('backup.tar', bigTarBytes)
    const transfer = await peakMemoryWhile(() => simulateUpload(baseUrl, auth, ticket, bigTarPath, bigTarBytes))
    const extraLiveTransfer = transfer.peakLive - transferBaseline.liveBytes
    writeLine(
      memoryLine({
        kind: 'backup',
        phase: 'transfer',
        fileBytes: TOTAL_BYTES,
        baseline: transferBaseline,
        peakLive: transfer.peakLive,
        peakRss: transfer.peakRss,
        wallMs: transfer.wallMs,
      }),
    )
    expect(extraLiveTransfer).toBeLessThan(BUDGET_BYTES)

    const preCompletionRestoreDirNames = await existingRestoreDirNames()
    const completionBaseline = await settledBaseline()
    const completion = await peakMemoryWhile(async () => {
      const completed = await completeBackupUpload(ticket.id)
      expect(completed.status).toBe(200)
      expect(await completed.json()).toEqual({ json: { accepted: true } })
    })
    const extraLiveCompletion = completion.peakLive - completionBaseline.liveBytes
    writeLine(
      memoryLine({
        kind: 'backup',
        phase: 'completion',
        fileBytes: TOTAL_BYTES,
        baseline: completionBaseline,
        peakLive: completion.peakLive,
        peakRss: completion.peakRss,
        wallMs: completion.wallMs,
      }),
    )
    expect(extraLiveCompletion).toBeLessThan(BUDGET_BYTES)

    await waitRestoreSettled()
    const report = peekRestoreJobPhase()
    expect(report.phase).toBe('failed')
    expect(report.error).toBe(descriptorFor('backup.error.memoryDb').fallbackMessage)
    writeLine(`memory spec kind=backup restore phase=${report.phase} err=${report.error} pid=${process.pid}`)
    expect(await readStagedUpload(ticket.id)).toBeNull()
    const leftoverRestoreDirNames = [...(await existingRestoreDirNames())].filter(
      (name) => !preWarmupRestoreDirNames.has(name) && !preCompletionRestoreDirNames.has(name),
    )
    expect(leftoverRestoreDirNames).toHaveLength(0)
  })
})
