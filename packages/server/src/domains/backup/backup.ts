import type { BackupFileDto } from '@kobato/api/contracts/admin/backup'
import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { AppRuntime } from '@kobato/server/infra/runtime'
import type { Readable } from 'node:stream'

import {
  deleteBackupRow,
  findBackupByTimestamp,
  findOldBackupRows,
  insertBackup,
  insertBackupIfMissing,
  listBackupRows,
  listBackupStoragePaths,
} from '@kobato/db/sqlite/operations/system/backup'
import { vacuumDatabaseInto } from '@kobato/db/sqlite/operations/system/maintenance'
import { createBackupCipher } from '@kobato/server/domains/backup/crypto'
import { createTarReadStream } from '@kobato/server/domains/backup/tar'
import { CONFIG_FILE_NAME, resolveConfigFilePath } from '@kobato/server/infra/config'
import { finishJobRun, startJobRun } from '@kobato/server/infra/db/job-run-recorder'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'
import { randomBytes } from 'node:crypto'
import { chmodSync, statSync } from 'node:fs'
import { copyFile, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createGzip } from 'node:zlib'

const log = getLogger('backup.service')

const BACKUP_ID_RE = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}(?:-[0-9a-f]{16})?$/

export function isValidBackupKey(key: string): boolean {
  return BACKUP_ID_RE.test(key)
}

export function buildBackupS3Key(backupId: string, encrypted = false): string {
  return `backup/backup-${backupId}.db.tar.gz${encrypted ? '.enc' : ''}`
}

function isEncryptedBackupKey(key: string): boolean {
  return key.endsWith('.enc')
}

function parseBackupIdFromKey(key: string): string | null {
  const match = /^backup\/backup-(.+)\.db(?:\.tar)?\.gz(?:\.enc)?$/.exec(key)
  if (match === null) {
    return null
  }
  return isValidBackupKey(match[1]) ? match[1] : null
}

export function isValidBackupStoragePath(key: string): boolean {
  return parseBackupIdFromKey(key) !== null
}

function restrictStagingFile(filePath: string): void {
  try {
    chmodSync(filePath, 0o600)
  } catch (error) {
    log.warn('Backup: failed to restrict staging file permissions', {
      filePath,
      err: error instanceof Error ? error.message : String(error),
    })
  }
}

async function reconcileBackups(db: Database, runtime: AppRuntime): Promise<void> {
  const known = new Set(await listBackupStoragePaths(db))
  const candidates: { key: string; size: number; driver: 's3' | 'local' }[] = []
  for (const { backend, driver } of runtime.storage.allBackends()) {
    try {
      for (const obj of await backend.list('backup/')) {
        candidates.push({ key: obj.key, size: obj.size, driver })
      }
    } catch (error) {
      log.warn('Reconcile: backend listing failed; continuing with the rest', { driver, error: String(error) })
    }
  }

  for (const obj of candidates) {
    if (known.has(obj.key)) {
      continue
    }
    const backupId = parseBackupIdFromKey(obj.key)
    if (backupId === null) {
      continue
    }
    await insertBackupIfMissing(db, {
      timestamp: backupId,
      storagePath: obj.key,
      storageDriver: obj.driver,
      byteSize: obj.size,
    })
    known.add(obj.key)
  }
}

export function resolveBackupEncryptionPassword(settings: BlogSettingsBundle | null): string | null {
  const encryption = settings?.backup?.encryption
  if (encryption?.enabled !== true) {
    return null
  }
  const password = encryption.password?.trim()
  if (password === undefined || password === '') {
    throw new BackupEncryptionMisconfiguredError(descriptorFor('backup.error.encryptionMisconfigured'))
  }
  return password
}

export function resolveStoredEncryptionPassword(settings: BlogSettingsBundle | null): string | null {
  return resolveBackupEncryptionPassword(settings)
}

export class BackupEncryptionMisconfiguredError extends Error {
  readonly descriptor: ErrorMessageDescriptor

  constructor(descriptor: ErrorMessageDescriptor) {
    super('Backup encryption is enabled but no password is stored.')
    this.descriptor = descriptor
    this.name = 'BackupEncryptionMisconfiguredError'
  }
}

interface CreateBackupOptions {
  passwordOverride?: string
  settings?: BlogSettingsBundle | null
  snapshotAnalyticsTo?: (stagingPath: string) => Promise<boolean>
}

let backupRunning = false

function tryBeginBackup(): boolean {
  if (backupRunning) {
    return false
  }
  backupRunning = true
  return true
}

export async function createBackup(
  db: Database,
  runtime: AppRuntime,
  createdBy: number | null = null,
  options: CreateBackupOptions = {},
): Promise<{ fileName: string; size: number; timestamp: string }> {
  if (!tryBeginBackup()) {
    throw new DomainError('CONFLICT', descriptorFor('backup.error.taskRunning'))
  }
  try {
    return await createBackupUnchecked(db, createdBy, options, runtime)
  } finally {
    backupRunning = false
  }
}

export async function createManualBackup(db: Database, runtime: AppRuntime, options: CreateBackupOptions = {}) {
  const runId = startJobRun(db, 'backup', 'manual')
  try {
    const result = await createBackup(db, runtime, null, options)
    finishJobRun(db, runId, 'success')
    return result
  } catch (error) {
    finishJobRun(db, runId, 'failed', error instanceof Error ? error.message : String(error))
    throw error
  }
}

async function createBackupUnchecked(
  db: Database,
  createdBy: number | null,
  options: CreateBackupOptions,
  runtime: AppRuntime,
): Promise<{ fileName: string; size: number; timestamp: string }> {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const backupId = `${timestamp}-${randomBytes(8).toString('hex')}`
  const override = options.passwordOverride?.trim()
  const password =
    override !== undefined && override !== ''
      ? override
      : resolveBackupEncryptionPassword(options.settings ?? runtime.settings.bundle())
  const key = buildBackupS3Key(backupId, password !== null)
  const attemptId = randomBytes(6).toString('hex')
  const stagingPath = path.join(tmpdir(), `kobato-backup-${backupId}-${attemptId}.db`)
  const analyticsStagingPath = path.join(tmpdir(), `kobato-backup-${backupId}-${attemptId}.duckdb`)
  let configStagingPath: string | null = null

  log.info('Starting backup', { key })

  vacuumDatabaseInto(db, stagingPath)
  restrictStagingFile(stagingPath)

  try {
    const entries: { name: string; path: string; size: number }[] = []
    try {
      if (
        await (options.snapshotAnalyticsTo ?? runtime.integrations.backup.snapshotAnalyticsTo)(analyticsStagingPath)
      ) {
        restrictStagingFile(analyticsStagingPath)
        entries.push({ name: 'analytics.duckdb', path: analyticsStagingPath, size: 0 })
      }
    } catch (error) {
      log.warn('Backup: analytics sidecar unavailable; archiving content only', {
        err: error instanceof Error ? error.message : String(error),
      })
    }

    entries.unshift({ name: 'kobato.db', path: stagingPath, size: 0 })

    const configPath = resolveConfigFilePath()
    if (configPath !== null) {
      try {
        configStagingPath = path.join(tmpdir(), `kobato-backup-${backupId}-${attemptId}.config.json`)
        await copyFile(configPath, configStagingPath)
        restrictStagingFile(configStagingPath)
        entries.push({ name: CONFIG_FILE_NAME, path: configStagingPath, size: 0 })
      } catch (error) {
        configStagingPath = null
        log.warn('Backup: config file unavailable; archiving without it', {
          err: error instanceof Error ? error.message : String(error),
        })
      }
    }

    for (const entry of entries) {
      entry.size = statSync(entry.path).size
    }
    const gzip = createGzip()
    const archive = createTarReadStream(entries).pipe(gzip)
    const { backend, driver } = runtime.storage.activeBackend()
    const stored = await backend.putStream({
      key,
      body: password !== null ? archive.pipe(createBackupCipher(password)) : archive,
      contentType: password !== null ? 'application/octet-stream' : 'application/gzip',
      visibility: 'private',
    })

    await insertBackup(db, {
      timestamp: backupId,
      storagePath: key,
      storageDriver: driver,
      byteSize: stored.size,
      createdBy,
    })

    log.info('Backup completed', {
      key,
      driver,
      size: stored.size,
      entries: entries.length,
      encrypted: password !== null,
    })
    return { fileName: key.split('/').pop()!, size: stored.size, timestamp: backupId }
  } finally {
    await unlink(stagingPath).catch(() => undefined)
    await unlink(analyticsStagingPath).catch(() => undefined)
    if (configStagingPath !== null) {
      await unlink(configStagingPath).catch(() => undefined)
    }
  }
}

export async function listBackups(
  db: Database,
  runtime: AppRuntime,
  limit?: number,
  continuationToken?: string,
): Promise<{ files: BackupFileDto[]; nextContinuationToken?: string }> {
  const offset = parseOffset(continuationToken)
  await reconcileBackups(db, runtime)
  const rows = await listBackupRows(db, limit, offset ?? undefined)
  const files: BackupFileDto[] = rows.map((row) => ({
    key: row.timestamp,
    fileName: row.storagePath.split('/').pop()!,
    size: row.byteSize,
    lastModified: row.createdAt.toISOString(),
    encrypted: isEncryptedBackupKey(row.storagePath),
  }))
  const nextContinuationToken = limit !== undefined && rows.length === limit ? String((offset ?? 0) + limit) : undefined
  return { files, nextContinuationToken }
}

function parseOffset(token: string | undefined): number | null {
  if (token === undefined || token === '') {
    return null
  }
  const n = Number.parseInt(token, 10)
  return Number.isFinite(n) && n >= 0 ? n : null
}

export async function getBackupBuffer(db: Database, timestamp: string, runtime: AppRuntime): Promise<Buffer> {
  const row = await findBackupByTimestamp(db, timestamp)
  if (row === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('backup.error.notFound'))
  }
  if (!isValidBackupStoragePath(row.storagePath)) {
    throw new DomainError('BAD_REQUEST', descriptorFor('backup.error.storagePathRead'))
  }
  return runtime.storage.backendFor(row.storageDriver).get(row.storagePath)
}

export async function getBackupStream(
  db: Database,
  timestamp: string,
  runtime: AppRuntime,
): Promise<{ stream: Readable; byteSize: number; encrypted: boolean; fileName: string }> {
  const row = await findBackupByTimestamp(db, timestamp)
  if (row === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('backup.error.notFound'))
  }
  if (!isValidBackupStoragePath(row.storagePath)) {
    throw new DomainError('BAD_REQUEST', descriptorFor('backup.error.storagePathDownload'))
  }
  const stream = await runtime.storage.backendFor(row.storageDriver).getStream(row.storagePath)
  return {
    stream,
    byteSize: row.byteSize,
    encrypted: isEncryptedBackupKey(row.storagePath),
    fileName: row.storagePath.split('/').pop()!,
  }
}

export async function isBackupEncrypted(db: Database, timestamp: string): Promise<boolean> {
  const row = await findBackupByTimestamp(db, timestamp)
  if (row === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('backup.error.notFound'))
  }
  return isEncryptedBackupKey(row.storagePath)
}

export async function deleteBackup(db: Database, timestamp: string, runtime: AppRuntime): Promise<void> {
  const row = await findBackupByTimestamp(db, timestamp)
  if (row === null) {
    log.warn('Backup delete: row not found; nothing to delete', { timestamp })
    return
  }
  if (!isValidBackupStoragePath(row.storagePath)) {
    log.warn('Backup delete: row storage path failed validation; object untouched', {
      timestamp,
      storagePath: row.storagePath,
    })
    await deleteBackupRow(db, row.id)
    return
  }
  try {
    await runtime.storage.backendFor(row.storageDriver).delete(row.storagePath)
  } catch (error) {
    log.warn('Backup file delete failed; removing row anyway', {
      timestamp,
      driver: row.storageDriver,
      error: String(error),
    })
  }
  await deleteBackupRow(db, row.id)
  log.info('Backup deleted', { timestamp, driver: row.storageDriver })
}

export async function cleanupOldBackups(db: Database, days: number, runtime: AppRuntime): Promise<void> {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
  const rows = await findOldBackupRows(db, cutoff)
  if (rows.length === 0) {
    return
  }
  log.info('Cleaning up old backups', { count: rows.length, cutoff: cutoff.toISOString() })
  for (const row of rows) {
    if (!isValidBackupStoragePath(row.storagePath)) {
      log.warn('Old backup row has an invalid storage path; object untouched', {
        timestamp: row.timestamp,
        storagePath: row.storagePath,
      })
      await deleteBackupRow(db, row.id)
      continue
    }
    try {
      await runtime.storage.backendFor(row.storageDriver).delete(row.storagePath)
    } catch (error) {
      log.warn('Old backup file delete failed; removing row anyway', { timestamp: row.timestamp, error: String(error) })
    }
    await deleteBackupRow(db, row.id)
  }
}
