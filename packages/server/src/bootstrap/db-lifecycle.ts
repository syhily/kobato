import type { AppRuntime } from '@kobato/server/infra/runtime'

import { type Database, type DatabaseHandle, closeDatabase, openDatabase } from '@kobato/db/sqlite/database'
import { defaultMigrationsFolder, migrateDatabase } from '@kobato/db/sqlite/migrate'
import {
  closeAnalyticsForRestore,
  initAnalyticsDatabase,
  snapshotAnalyticsTo,
} from '@kobato/server/bootstrap/analytics-lifecycle'
import { ManagedEngine } from '@kobato/server/bootstrap/managed-engine'
import { assembleRuntime, notifyCacheWipeFailed } from '@kobato/server/bootstrap/runtime-assembly'
import { rescheduleArchive } from '@kobato/server/bootstrap/schedulers/audit-scheduler'
import { rescheduleBackup } from '@kobato/server/bootstrap/schedulers/backup-scheduler'
import { rescheduleGeoipUpdate } from '@kobato/server/bootstrap/schedulers/geoip-update-scheduler'
import { recoverPreRestoreFiles, sweepStaleRestoreDirs } from '@kobato/server/domains/backup/restore'
import { createRestoreCompletion } from '@kobato/server/domains/backup/restore-completion'
import { wireRestoreMachine } from '@kobato/server/domains/backup/restore-machine'
import { resetLikeTokenSweep, startLikeTokenSweep } from '@kobato/server/domains/engagement/likes'
import { wireWebmentionPostPublishHook } from '@kobato/server/domains/engagement/webmentions/enqueue'
import { syncObservabilityRetention } from '@kobato/server/domains/observability/retention'
import { syncObservabilityRuntime } from '@kobato/server/domains/observability/runtime-manager'
import { runAssetUrlBackfillOnceAtBoot } from '@kobato/server/domains/publishing/asset-url-backfill'
import { registerSectionChangeHandler } from '@kobato/server/domains/settings/section-changes'
import { clearLocalizedOutputs, wipeCacheForRestore } from '@kobato/server/infra/cache/registry'
import { isVitest } from '@kobato/server/infra/config'
import {
  flushAllBatchers,
  initAllBatchers,
  replayAllDeadLetters,
  resetAllBatchers,
} from '@kobato/server/infra/db/batcher-registry'
import { sweepOrphanedJobRuns } from '@kobato/server/infra/db/job-run-recorder'
import { resolveDatabasePath, resolveMigrationsRoot } from '@kobato/server/infra/db/paths'
import { startQueryDiagnostics } from '@kobato/server/infra/db/query-diagnostics'
import { readDevHostFlag, writeDevHostFlag } from '@kobato/server/infra/dev-host-state'
import { invalidateMailTransportCache } from '@kobato/server/infra/email/sender'
import '@kobato/server/domains/analytics/batcher'
import '@kobato/server/domains/analytics/service'
import '@kobato/server/domains/audit/batcher'
import { setJobHandleGetter } from '@kobato/server/infra/job-registry'
import { closeHttpServer, setServerPhase } from '@kobato/server/infra/lifecycle'
import { getLogger } from '@kobato/server/infra/logger'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'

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
  setJobHandleGetter({ getDatabaseHandle: () => engine.get() })
  wireWebmentionPostPublishHook()
  initAllBatchers(handle)
  startLikeTokenSweep(handle.db)
  return handle
}

let activeRuntime: AppRuntime | null = null

export function getAppRuntime(): AppRuntime {
  if (activeRuntime === null) {
    throw new Error('AppRuntime has not been assembled — call bootDatabase() first')
  }
  return activeRuntime
}

async function initDatabase(): Promise<void> {
  const handle = wireDatabase(await engine.init())
  activeRuntime = assembleRuntime({ db: handle.db, getDb, snapshotAnalyticsTo })
  sweepOrphanedJobRuns(handle.db)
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
      void replayAllDeadLetters()
      await sweepStaleRestoreDirs()
    }

    wireRestoreMachine({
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
    })

    const reclaimLocalizedOutputs = () => clearLocalizedOutputs()
    registerSectionChangeHandler('general', reclaimLocalizedOutputs)
    registerSectionChangeHandler('content', reclaimLocalizedOutputs)
    registerSectionChangeHandler('assets', reclaimLocalizedOutputs)
    registerSectionChangeHandler('sidebar', reclaimLocalizedOutputs)
    registerSectionChangeHandler('fonts', reclaimLocalizedOutputs)
    registerSectionChangeHandler('backup', () => rescheduleBackup())
    registerSectionChangeHandler('limits', () => rescheduleArchive())
    registerSectionChangeHandler('mail', invalidateMailTransportCache)
    registerSectionChangeHandler('analytics', () => rescheduleGeoipUpdate())
    registerSectionChangeHandler('observability', () =>
      Promise.all([
        syncObservabilityRuntime(getBlogSettingsBundleSync()),
        syncObservabilityRetention(getBlogSettingsBundleSync()),
      ]).then(() => undefined),
    )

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
  await flushAllBatchers()
  await resetAllBatchers()
  resetLikeTokenSweep()
  await engine.closeForSwap()
  await closeAnalyticsForRestore()
}

export async function reopenDatabase(): Promise<DatabaseHandle> {
  const open = engine.peek()
  if (open !== null) {
    return open
  }
  const handle = wireDatabase(await engine.init())
  activeRuntime = assembleRuntime({ db: handle.db, getDb, snapshotAnalyticsTo })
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

export function getDatabaseHandle(): DatabaseHandle {
  return engine.get()
}

function isSqliteEngine(value: unknown): value is DatabaseHandle {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  return 'db' in value && 'client' in value && 'path' in value && 'closed' in value
}
