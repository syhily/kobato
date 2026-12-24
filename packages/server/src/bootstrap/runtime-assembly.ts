import type { Database } from '@kobato/db/sqlite/database'

import { JOB_RUN_NOTIFICATION_SOURCE } from '@kobato/api/contracts/account/notifications'
import {
  BackupEncryptionMisconfiguredError,
  wireBackupEncryption,
  wireBackupSnapshots,
} from '@kobato/server/domains/backup/backup'
import { flipBrandingDrivers } from '@kobato/server/domains/media/branding/storage'
import { wireS3Migration } from '@kobato/server/domains/media/storage/s3-migration'
import { notifyAdmins } from '@kobato/server/domains/notifications/service'
import { backfillStorageAssetUrls } from '@kobato/server/domains/publishing/asset-url-backfill'
import { updateBlogSettingsSection } from '@kobato/server/domains/settings/service'
import { serverConfig } from '@kobato/server/infra/config'
import { wireJobFailureNotifier, wireJobRunRecorder } from '@kobato/server/infra/db/job-run-recorder'
import { descriptorFor } from '@kobato/server/infra/http/errors'
import {
  createSettingsReader,
  setActiveRuntime,
  type AppRuntime,
  type DatabaseLifecycle,
  type SettingsReader,
} from '@kobato/server/infra/runtime'
import { getBlogSettingsBundleSync, requireSettingsSection } from '@kobato/server/infra/settings-holder'

export interface RuntimeAssemblyInput {
  db: Database
  getDb: () => Database
  snapshotAnalyticsTo: (stagingPath: string) => Promise<boolean>
  databaseLifecycle: DatabaseLifecycle
}

export function createAppRuntime(input: {
  db: Database
  settings: SettingsReader
  databaseLifecycle: DatabaseLifecycle
}): AppRuntime {
  return {
    db: input.db,
    settings: input.settings,
    secrets: {
      sessionSecret: serverConfig.security.sessionSecret,
      encryptionKey: serverConfig.security.encryptionKey,
    },
    database: input.databaseLifecycle,
  }
}

export function notifyCacheWipeFailed(getDb: () => Database): void {
  notifyAdmins(
    getDb(),
    {
      titleKey: 'notification.backup.cacheWipeFailed.title',
      bodyKey: 'notification.backup.cacheWipeFailed.body',
    },
    getBlogSettingsBundleSync(),
  )
}

export function assembleRuntime(input: RuntimeAssemblyInput): AppRuntime {
  const runtime = createAppRuntime({
    db: input.db,
    settings: createSettingsReader(() => getBlogSettingsBundleSync()),
    databaseLifecycle: input.databaseLifecycle,
  })
  setActiveRuntime(runtime)
  wireDomainIntegrations(input.getDb, input.snapshotAnalyticsTo)
  return runtime
}

function wireDomainIntegrations(
  getDb: () => Database,
  snapshotAnalyticsTo: RuntimeAssemblyInput['snapshotAnalyticsTo'],
): void {
  wireJobRunRecorder({ getDb })
  wireJobFailureNotifier(({ taskKey, error }) => {
    notifyAdmins(
      getDb(),
      {
        titleKey: 'notification.job.failed.title',
        titleParams: { taskKey },
        bodyKey: 'notification.job.failed.body',
        bodyParams: { taskKey, hasError: error !== null ? 'yes' : 'no', error: error ?? '' },
        source: JOB_RUN_NOTIFICATION_SOURCE,
        actionUrl: '/admin/tasks',
      },
      getBlogSettingsBundleSync(),
    )
  })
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
  wireS3Migration({
    persistFlippedStorage: async (db, storage) => {
      const settings = getBlogSettingsBundleSync()
      const current = requireSettingsSection('assets')
      await updateBlogSettingsSection(db, 'assets', { asset: current.asset, upload: current.upload, storage }, null, {
        allowStorageConfigOverride: true,
        currentBundle: settings,
      })
    },
    flipBrandingDrivers,
    postSwitchBackfill: async (db) => backfillStorageAssetUrls(db),
  })
}
