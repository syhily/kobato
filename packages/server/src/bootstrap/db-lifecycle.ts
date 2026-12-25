import type { DatabaseLifecycle } from '@kobato/server/infra/runtime'

import { type Database, type DatabaseHandle, closeDatabase, openDatabase } from '@kobato/db/sqlite/database'
import { defaultMigrationsFolder, migrateDatabase } from '@kobato/db/sqlite/migrate'
import {
  closeAnalyticsForRestore,
  initAnalyticsDatabase,
  snapshotAnalyticsTo,
} from '@kobato/server/bootstrap/analytics-lifecycle'
import { ManagedEngine } from '@kobato/server/bootstrap/managed-engine'
import { assembleRuntime, notifyCacheWipeFailed } from '@kobato/server/bootstrap/runtime-assembly'
import { recoverPreRestoreFiles, sweepStaleRestoreDirs } from '@kobato/server/domains/backup/restore'
import { createRestoreCompletion } from '@kobato/server/domains/backup/restore-completion'
import { runAssetUrlBackfillOnceAtBoot } from '@kobato/server/domains/publishing/asset-url-backfill'
import { wipeCacheForRestore } from '@kobato/server/infra/cache/registry'
import { isVitest } from '@kobato/server/infra/config'
import { sweepOrphanedJobRuns } from '@kobato/server/infra/db/job-run-recorder'
import { resolveAnalyticsPath, resolveDatabasePath, resolveMigrationsRoot } from '@kobato/server/infra/db/paths'
import { startQueryDiagnostics } from '@kobato/server/infra/db/query-diagnostics'
import { readDevHostFlag, writeDevHostFlag } from '@kobato/server/infra/dev-host-state'
import { closeHttpServer, setServerPhase } from '@kobato/server/infra/lifecycle'
import { getLogger } from '@kobato/server/infra/logger'
import { resolveRuntimePaths } from '@kobato/server/infra/runtime-paths'
import {
  disposeAllTaskQueues,
  drainAllTaskQueues,
  initTaskQueues,
  replayTaskQueueDeadLetters,
} from '@kobato/server/infra/task-queue-registry'
import '@kobato/server/domains/analytics/batcher'
import '@kobato/server/domains/analytics/service'
import '@kobato/server/domains/audit/batcher'
import path from 'node:path'

const MIGRATIONS_RAN = 'migrationsRan'

const engine = new ManagedEngine<DatabaseHandle>(
  {
    open: () => openDatabase(resolveDatabasePath()),
    close: closeDatabase,
    isHandle: isSqliteEngine,
  },
  'handle',
)

const migrationLog = getLogger('db:migrations')

async function migrateContentDatabase(db: Database): Promise<void> {
  const migrationsRoot = resolveMigrationsRoot()
  migrateDatabase(db, {
    migrationsFolder: defaultMigrationsFolder(migrationsRoot ?? undefined),
    logger: migrationLog,
  })
}

function wireDatabase(handle: DatabaseHandle): DatabaseHandle {
  initTaskQueues()
  return handle
}

const databaseLifecycle: DatabaseLifecycle = {
  drain: async () => {
    setServerPhase('restarting')
    await closeHttpServer()
  },
  prepareForSwap: prepareDatabaseForRestore,
  reopenAfterSwap: reopenDatabaseAndGetDb,
  complete: createRestoreCompletion({
    reopenDatabase,
    getDb,
    migrateDatabase: migrateContentDatabase,
    wipeCache: wipeCacheForRestore,
    notifyCacheWipeFailed: () => notifyCacheWipeFailed(getDb),
  }),
}

async function initDatabase(): Promise<void> {
  const handle = wireDatabase(await engine.init())
  assembleRuntime({
    handle,
    getDb,
    snapshotAnalyticsTo,
    databaseLifecycle,
    paths: runtimePathsForDatabase(),
  })
  sweepOrphanedJobRuns(handle.db)
}

function runtimePathsForDatabase() {
  const database = resolveDatabasePath()
  return resolveRuntimePaths({
    dataDir: path.dirname(database),
    database,
    analyticsDatabase: resolveAnalyticsPath(),
  })
}

let bootPromise: Promise<void> | null = null

export function bootDatabase(): Promise<void> {
  bootPromise ??= runBoot()
  return bootPromise
}

async function runBoot(): Promise<void> {
  try {
    if (!isVitest()) {
      await recoverPreRestoreFiles()
    }

    await initDatabase()

    startQueryDiagnostics()

    if (!isVitest()) {
      await initAnalyticsDatabase(getDb())
      void replayTaskQueueDeadLetters()
      await sweepStaleRestoreDirs()
    }

    if (!readDevHostFlag(MIGRATIONS_RAN)) {
      await migrateContentDatabase(getDb())
      writeDevHostFlag(MIGRATIONS_RAN, true)
    }

    if (!isVitest()) {
      void runAssetUrlBackfillOnceAtBoot(getDb())
    }
  } catch (err) {
    bootPromise = null
    throw err
  }
}

async function prepareDatabaseForRestore(): Promise<void> {
  await drainAllTaskQueues()
  await disposeAllTaskQueues()
  await engine.closeForSwap()
  await closeAnalyticsForRestore()
}

export async function reopenDatabase(): Promise<DatabaseHandle> {
  const open = engine.peek()
  if (open !== null) {
    return open
  }
  const handle = wireDatabase(await engine.init())
  assembleRuntime({
    handle,
    getDb,
    snapshotAnalyticsTo,
    databaseLifecycle,
    paths: runtimePathsForDatabase(),
  })
  await initAnalyticsDatabase(handle.db)
  return handle
}

async function reopenDatabaseAndGetDb(): Promise<Database> {
  const handle = await reopenDatabase()
  return handle.db
}

export function getDb(): Database {
  return engine.get().db
}

export function adoptDatabaseHandle(handle: DatabaseHandle): void {
  engine.adopt(handle)
  assembleRuntime({
    handle,
    getDb,
    snapshotAnalyticsTo,
    databaseLifecycle,
    paths: runtimePathsForDatabase(),
  })
}

export function getDatabaseHandle(): DatabaseHandle {
  return engine.get()
}

function isSqliteEngine(value: unknown): value is DatabaseHandle {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  return 'db' in value && 'client' in value && 'path' in value && 'closed' in value
}
