import type { Database, DatabaseHandle } from '@kobato/db/sqlite/database'
import type { RuntimePaths } from '@kobato/server/infra/runtime-paths'

import { JOB_RUN_NOTIFICATION_SOURCE } from '@kobato/api/contracts/account/notifications'
import { BUILTIN_JOBS } from '@kobato/server/bootstrap/jobs-catalog'
import { flipBrandingDrivers } from '@kobato/server/domains/media/branding/storage'
import { notifyAdmins } from '@kobato/server/domains/notifications/service'
import { syncObservabilityRetention } from '@kobato/server/domains/observability/retention'
import { syncObservabilityRuntime } from '@kobato/server/domains/observability/runtime-manager'
import { backfillStorageAssetUrls } from '@kobato/server/domains/publishing/asset-url-backfill'
import { SECTION_CHANGE_HANDLERS } from '@kobato/server/domains/settings/section-changes'
import { updateBlogSettingsSection } from '@kobato/server/domains/settings/service'
import { getActiveRuntime } from '@kobato/server/infra/active-runtime'
import {
  createAppRuntime,
  setProductionRuntime,
  type AppRuntime,
  type DatabaseLifecycle,
} from '@kobato/server/infra/runtime'
import { getSettingsReader, getProcessSettingsStore } from '@kobato/server/infra/settings-holder'
import { type SettingsStore } from '@kobato/server/infra/settings-store'
import { warmContentCaches } from '@kobato/server/render/warmup/content-cache'

export interface RuntimeAssemblyInput {
  handle: DatabaseHandle
  getDb: () => Database
  snapshotAnalyticsTo: (stagingPath: string) => Promise<boolean>
  databaseLifecycle: DatabaseLifecycle
  settingsStore?: SettingsStore
  paths?: RuntimePaths
}

export function notifyCacheWipeFailed(getDb: () => Database): void {
  notifyAdmins(
    getDb(),
    {
      titleKey: 'notification.backup.cacheWipeFailed.title',
      bodyKey: 'notification.backup.cacheWipeFailed.body',
    },
    getSettingsReader().bundle(),
  )
}

export function assembleRuntime(input: RuntimeAssemblyInput): AppRuntime {
  const settingsStore = input.settingsStore ?? getProcessSettingsStore()
  const getDb = input.getDb
  const runtime = createAppRuntime({
    handle: input.handle,
    jobDefinitions: BUILTIN_JOBS,
    settingsStore,
    paths: input.paths,
    databaseLifecycle: input.databaseLifecycle,
    integrations: {
      backup: {
        snapshotAnalyticsTo: input.snapshotAnalyticsTo,
        resolveEncryptionPassword: () => {
          const encryption = settingsStore.bundle()?.backup?.encryption
          if (encryption?.enabled !== true) {
            return null
          }
          const password = encryption.password?.trim()
          if (password === undefined || password === '') {
            return null
          }
          return password
        },
      },
      migration: {
        persistFlippedStorage: async (db, storage) => {
          const settings = settingsStore.bundle()
          const current = settingsStore.section('assets')
          await updateBlogSettingsSection(
            db,
            'assets',
            { asset: current.asset, upload: current.upload, storage },
            null,
            {
              allowStorageConfigOverride: true,
              currentBundle: settings,
              settingsStore,
            },
          )
        },
        flipBrandingDrivers,
        postSwitchBackfill: async (db) => {
          await backfillStorageAssetUrls(db, settingsStore.bundle())
        },
      },
      warmContent: (og) => warmContentCaches(og, settingsStore.bundle()),
      sectionChanges: {
        ...SECTION_CHANGE_HANDLERS,
        observability: async () => {
          const settings = settingsStore.bundle()
          const obsPorts = getActiveRuntime()?.integrations.observability
          await Promise.all([
            syncObservabilityRuntime(settings, obsPorts),
            obsPorts?.syncObservabilityRetention
              ? obsPorts.syncObservabilityRetention(settings)
              : syncObservabilityRetention(settings),
          ])
        },
      },
      jobFailureNotice: ({ taskKey, error }) => {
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
          settingsStore.bundle(),
        )
      },
    },
  })
  setProductionRuntime(runtime)
  return runtime
}
