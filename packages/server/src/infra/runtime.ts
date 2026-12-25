import type { AssetsSettings, BlogSettingsBundle, StorageDriver } from '@kobato/api/floor/settings/types'
import type { Database, DatabaseHandle } from '@kobato/db/sqlite/database'
import type { MailTransport } from '@kobato/server/infra/email/types'
import type { StorageBackend } from '@kobato/server/infra/storage/backend'
import type { LookupAddress } from 'node:dns'

import { getDefaultRuntimePaths } from '@kobato/server/infra/data-paths'
import { finishJobRun as finishJobRunDb, startJobRun } from '@kobato/server/infra/db/job-run-recorder'
import { createMailTransportResolver } from '@kobato/server/infra/email/transport-factory'
import { type JobDefinition, type JobHistorySink, JobScheduler } from '@kobato/server/infra/job-scheduler'
import { defaultRateLimiterRegistry, RateLimiterRegistry } from '@kobato/server/infra/rate-limit'
import { resolveRuntimePaths, type RuntimePaths } from '@kobato/server/infra/runtime-paths'
import {
  createSettingsStore,
  getProcessSettingsStore,
  type SettingsReader,
  type SettingsStore,
} from '@kobato/server/infra/settings-holder'
import { defaultStorageRegistry, StorageRegistry } from '@kobato/server/infra/storage/registry'

export type MailTransportResolver = (mail: NonNullable<BlogSettingsBundle['mail']>['mail']) => MailTransport

export interface DatabaseLifecycle {
  drain(): Promise<void> | void
  prepareForSwap(): Promise<void> | void
  reopenAfterSwap(): Promise<Database>
  complete(success: boolean, error?: Error): Promise<void>
}

export interface NetPorts {
  fetch: typeof globalThis.fetch
  dnsLookup: (host: string) => Promise<LookupAddress[]>
}

export interface AppRuntime {
  readonly handle: DatabaseHandle
  readonly db: Database
  readonly settings: SettingsReader
  readonly settingsStore: SettingsStore
  readonly paths: RuntimePaths
  readonly storage: StorageRegistry
  readonly rateLimits: RateLimiterRegistry
  readonly net: NetPorts
  readonly mail: { resolveTransport: MailTransportResolver }
  readonly jobs: JobScheduler
  readonly database: DatabaseLifecycle | null
  readonly integrations: AppRuntimeIntegrations
}

export interface AppRuntimeIntegrations {
  backup: {
    snapshotAnalyticsTo: (stagingPath: string) => Promise<boolean>
    resolveEncryptionPassword: () => string | null
  }
  migration: {
    persistFlippedStorage: (db: Database, storage: AssetsSettings['storage']) => Promise<void>
    flipBrandingDrivers: (db: Database, from: StorageDriver, to: StorageDriver) => Promise<void>
    postSwitchBackfill: (db: Database) => Promise<unknown>
  }
  jobFailureNotice: (notice: { taskKey: string; error: string | null }) => void
}

export interface AppRuntimeOptions {
  handle: DatabaseHandle
  settingsStore?: SettingsStore
  initialSettings?: BlogSettingsBundle | null
  paths?: RuntimePaths
  dataDir?: string
  storageBackends?: Partial<Record<StorageDriver, StorageBackend>>
  net?: Partial<NetPorts>
  mailTransportResolver?: MailTransportResolver
  databaseLifecycle?: DatabaseLifecycle | null
  jobHistory?: JobHistorySink
  integrations?: Partial<AppRuntimeIntegrations>
  jobDefinitions?: readonly JobDefinition[]
  rateLimits?: RateLimiterRegistry
}

export function createAppRuntime(options: AppRuntimeOptions): AppRuntime {
  const settingsStore = options.settingsStore ?? createSettingsStore(options.initialSettings ?? null)
  const paths =
    options.paths ??
    (options.dataDir !== undefined ? resolveRuntimePaths({ dataDir: options.dataDir }) : getDefaultRuntimePaths())
  const storage =
    options.storageBackends !== undefined
      ? new StorageRegistry({
          getStorageDir: () => paths.storage,
          getS3Config: () => settingsStore.bundle()?.assets?.storage,
          backends: options.storageBackends,
        })
      : defaultStorageRegistry
  const rateLimits =
    options.rateLimits ??
    (options.initialSettings !== undefined || options.settingsStore !== undefined
      ? new RateLimiterRegistry(() => settingsStore.bundle())
      : defaultRateLimiterRegistry)
  const net: NetPorts = {
    fetch: options.net?.fetch ?? ((input, init) => globalThis.fetch(input, init)),
    dnsLookup: options.net?.dnsLookup ?? defaultDnsLookupPort,
  }
  const mailResolve = createMailTransportResolver(options.mailTransportResolver)
  const jobHistory = options.jobHistory ?? {
    start: (taskKey: string) => startJobRun(options.handle.db, taskKey, 'scheduled'),
    finish: (runId: number | null, status: 'success' | 'failed', error?: string) => {
      const taskKey = finishJobRunDb(options.handle.db, runId, status, error)
      if (status === 'failed' && taskKey !== null) {
        options.integrations?.jobFailureNotice?.({ taskKey, error: error ?? null })
      }
    },
  }
  const jobs = new JobScheduler({
    getHandle: () => options.handle,
    settings: settingsStore,
    storage,
    rateLimits,
    getRuntime: () => runtime,
    history: jobHistory,
  })
  if (options.jobDefinitions !== undefined) {
    jobs.registerAll(options.jobDefinitions)
  }
  const runtime: AppRuntime = {
    handle: options.handle,
    db: options.handle.db,
    settings: settingsStore,
    settingsStore,
    paths,
    storage,
    rateLimits,
    net,
    mail: { resolveTransport: mailResolve },
    jobs,
    database: options.databaseLifecycle ?? null,
    integrations: {
      backup: options.integrations?.backup ?? {
        snapshotAnalyticsTo: () => Promise.resolve(false),
        resolveEncryptionPassword: () => null,
      },
      migration: options.integrations?.migration ?? {
        persistFlippedStorage: () => Promise.resolve(),
        flipBrandingDrivers: async () => undefined,
        postSwitchBackfill: () => Promise.resolve(),
      },
      jobFailureNotice: options.integrations?.jobFailureNotice ?? (() => undefined),
    },
  }
  return runtime
}

export function createIsolatedRuntime(options: {
  handle: DatabaseHandle
  initialSettings?: BlogSettingsBundle | null
  dataDir?: string
  storageBackends?: Partial<Record<StorageDriver, StorageBackend>>
  mailTransportResolver?: MailTransportResolver
  net?: Partial<NetPorts>
  jobDefinitions?: readonly JobDefinition[]
  rateLimits?: RateLimiterRegistry
}): AppRuntime {
  return createAppRuntime({
    handle: options.handle,
    initialSettings: options.initialSettings ?? null,
    dataDir: options.dataDir,
    storageBackends: options.storageBackends,
    mailTransportResolver: options.mailTransportResolver,
    net: options.net,
    jobDefinitions: options.jobDefinitions,
  })
}

let activeProductionRuntime: AppRuntime | null = null

export function setProductionRuntime(runtime: AppRuntime): void {
  activeProductionRuntime = runtime
}

export function getProductionRuntime(): AppRuntime | null {
  return activeProductionRuntime
}

export function requireProductionRuntime(): AppRuntime {
  if (activeProductionRuntime === null) {
    throw new Error('AppRuntime is not initialized')
  }
  return activeProductionRuntime
}

const defaultDnsLookupPort: (host: string) => Promise<import('node:dns').LookupAddress[]> = async (host) => {
  const dns = await import('node:dns/promises')
  return dns.lookup(host, { all: true })
}

export function runtimeSettings() {
  return activeProductionRuntime?.settings ?? getProcessSettingsStore()
}
