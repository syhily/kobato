import type { Database, DatabaseHandle } from '@kobato/db/sqlite/database'

import { JOB_RUN_NOTIFICATION_SOURCE } from '@kobato/api/contracts/public/notifications'
import { closeDatabase, databaseOf, openDatabase } from '@kobato/db/sqlite/database'
import { defaultMigrationsFolder, migrateDatabase } from '@kobato/db/sqlite/migrate'

import { rescheduleGeoipUpdate } from '../domains/analytics/geoip/scheduler'
import { flipBrandingDrivers } from '../domains/assets/services/storage'
import { rescheduleArchive } from '../domains/audit/services/scheduler'
import { wireSessionStorageDb } from '../domains/auth/session-storage'
import { createRestoreCompletion } from '../domains/backup/restore-completion'
import { wireRestoreMachine } from '../domains/backup/restore-machine'
import { rescheduleBackup } from '../domains/backup/scheduler'
import {
  BackupEncryptionMisconfiguredError,
  wireBackupEncryption,
  wireBackupSnapshots,
} from '../domains/backup/services/backup'
import { recoverPreRestoreFiles, sweepStaleRestoreDirs } from '../domains/backup/services/restore'
import { resetLikeTokenSweep, startLikeTokenSweep } from '../domains/comments/services/likes'
import { backfillStorageAssetUrls, runAssetUrlBackfillOnceAtBoot } from '../domains/content/services/asset-url-backfill'
import { notifyAdmins } from '../domains/notifications/service'
import { syncObservabilityRetention } from '../domains/observability/retention'
import { syncObservabilityRuntime } from '../domains/observability/runtime-manager'
import { updateBlogSettingsSection } from '../domains/settings/services/core'
import { registerSectionChangeHandler } from '../domains/settings/services/section-changes'
import { wireS3Migration } from '../domains/storage/s3-migration'
import { wireWebmentionPostPublishHook } from '../domains/webmentions/enqueue'
import { getBlogSettingsBundleSync, requireSettingsSection } from '../floor/settings/snapshot'
import { clearLocalizedOutputs, wipeCacheForRestore } from '../infra/cache/registry'
import { isVitest } from '../infra/config'
import { flushAllBatchers, initAllBatchers, replayAllDeadLetters, resetAllBatchers } from '../infra/db/batcher-registry'
import { sweepOrphanedJobRuns, wireJobFailureNotifier, wireJobRunRecorder } from '../infra/db/job-run-recorder'
import { resolveDatabasePath, resolveMigrationsRoot } from '../infra/db/paths'
import { startQueryDiagnostics } from '../infra/db/query-diagnostics'
import { readDevHostFlag, writeDevHostFlag } from '../infra/dev-host-state'
import { invalidateMailTransportCache } from '../infra/email/sender'
import { descriptorFor } from '../infra/http/errors'
import { setJobHandleGetter } from '../infra/job-registry'
import { closeHttpServer, setServerPhase } from '../infra/lifecycle'
import '../domains/analytics/services/batcher'
import '../domains/analytics/services/pv-batcher'
import '../domains/audit/services/batcher'
import { getLogger } from '../infra/logger'
import { closeAnalyticsForRestore, initAnalyticsDatabase, snapshotAnalyticsTo } from './analytics-lifecycle'
import { ManagedEngine } from './managed-engine'

const MIGRATIONS_RAN = 'migrationsRan'

const engine = new ManagedEngine<DatabaseHandle>(
  {
    open: () => openDatabase(resolveDatabasePath()),
    close: closeDatabase,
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
  wireSessionStorageDb({ getDb })
  wireJobRunRecorder({ getDb })
  wireJobFailureNotifier(({ taskKey, error }) => {
    notifyAdmins(getDb(), {
      titleKey: 'notification.job.failed.title',
      titleParams: { taskKey },
      bodyKey: 'notification.job.failed.body',
      bodyParams: { taskKey, hasError: error !== null ? 'yes' : 'no', error: error ?? '' },
      source: JOB_RUN_NOTIFICATION_SOURCE,
      actionUrl: '/admin/tasks',
    })
  })
  setJobHandleGetter({ getDatabaseHandle: () => engine.get() })
  wireBackupSnapshots({ snapshotAnalyticsTo })
  wireBackupEncryption({
    resolveEncryptionPassword: () => {
      const encryption = getBlogSettingsBundleSync()?.backup?.encryption
      if (encryption?.enabled !== true) {
        return null
      }
      const password = encryption.password?.trim()
      if (password === undefined || password === '') {
        throw new BackupEncryptionMisconfiguredError(descriptorFor('backup.error.encryptionMisconfigured'))
      }
      return password
    },
  })
  wireWebmentionPostPublishHook()
  wireS3Migration({
    persistFlippedStorage: async (db, storage) => {
      const current = requireSettingsSection('assets')
      await updateBlogSettingsSection(db, 'assets', { asset: current.asset, upload: current.upload, storage }, null, {
        allowStorageConfigOverride: true,
      })
    },
    flipBrandingDrivers,
    postSwitchBackfill: async (db) => backfillStorageAssetUrls(db),
  })
  initAllBatchers(handle)
  startLikeTokenSweep(databaseOf(handle))
  return handle
}

async function initDatabase(): Promise<void> {
  const handle = wireDatabase(await engine.init())
  sweepOrphanedJobRuns(databaseOf(handle))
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
        notifyCacheWipeFailed: () => {
          notifyAdmins(getDb(), {
            titleKey: 'notification.backup.cacheWipeFailed.title',
            bodyKey: 'notification.backup.cacheWipeFailed.body',
          })
        },
      }),
    })

    const reclaimLocalizedOutputs = () => clearLocalizedOutputs()
    registerSectionChangeHandler('general', reclaimLocalizedOutputs)
    registerSectionChangeHandler('content', reclaimLocalizedOutputs)
    registerSectionChangeHandler('assets', reclaimLocalizedOutputs)
    registerSectionChangeHandler('sidebar', reclaimLocalizedOutputs)
    registerSectionChangeHandler('fonts', reclaimLocalizedOutputs)
    registerSectionChangeHandler('backup', rescheduleBackup)
    registerSectionChangeHandler('limits', rescheduleArchive)
    registerSectionChangeHandler('mail', invalidateMailTransportCache)
    registerSectionChangeHandler('analytics', rescheduleGeoipUpdate)
    registerSectionChangeHandler('observability', () =>
      Promise.all([syncObservabilityRuntime(), syncObservabilityRetention()]).then(() => undefined),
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

export async function prepareDatabaseForRestore(): Promise<void> {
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
  await initAnalyticsDatabase(databaseOf(handle))
  return handle
}

export async function reopenDatabaseAndGetDb(): Promise<Database> {
  const handle = await reopenDatabase()
  return databaseOf(handle)
}

export function getDb(): Database {
  return databaseOf(engine.get())
}

export function getDatabaseHandle(): DatabaseHandle {
  return engine.get()
}
