import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { AssetsSettings, BlogSettingsBundle, StorageDriver } from '@kobato/api/floor/settings/types'
import type { Database, DatabaseHandle } from '@kobato/db/sqlite/database'
import type { MailTransport } from '@kobato/server/infra/email/types'
import type { safeFetch } from '@kobato/server/infra/safe-fetch'
import type { StorageBackend } from '@kobato/server/infra/storage/backend'
import type { LookupAddress } from 'node:dns'
import type { Readable } from 'node:stream'

import { getActiveRuntime, requireActiveRuntime, setActiveRuntime } from '@kobato/server/infra/active-runtime'
import { getDefaultRuntimePaths } from '@kobato/server/infra/data-paths'
import { JobRunRecorder } from '@kobato/server/infra/db/job-run-recorder'
import { createMailTransportResolver } from '@kobato/server/infra/email/transport-factory'
import { type JobDefinition, type JobHistorySink, JobScheduler } from '@kobato/server/infra/job-scheduler'
import { RateLimiterRegistry } from '@kobato/server/infra/rate-limit'
import { resolveRuntimePaths, type RuntimePaths } from '@kobato/server/infra/runtime-paths'
import { getProcessSettingsStore } from '@kobato/server/infra/settings-holder'
import { createSettingsStore, type SettingsReader, type SettingsStore } from '@kobato/server/infra/settings-store'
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
  safeFetch: typeof safeFetch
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
  readonly jobRecorder: JobRunRecorder
  readonly integrations: AppRuntimeIntegrations
}

export type SectionChangeHandler = () => void | Promise<void>
export type SectionChangeTable = Readonly<Partial<Record<SettingsSection, SectionChangeHandler>>>

export interface OgWarmTarget {
  slug: string
  title: string
  summary: string
  cover: string
}

export interface StagedBackupDescriptor {
  dir: string
  content: string | null
  analytics: string | null
  config: string | null
}

export interface RestoreClaimJobLike {
  restoreFn: () => Promise<unknown>
  afterReopenFn?: (db: Database) => Promise<void>
  onFailureFn?: () => void
}

export interface RestoreWorkflowPorts {
  peekRestoreJobPhase: () => { phase: string }
  consumeRestoreJobReport: () => unknown
  stageUploadedBackup: (
    file: File,
    options: { allowAnalyticsOnly: boolean; password?: string; parkEncrypted?: boolean },
  ) => Promise<StagedBackupDescriptor | { encrypted: true; token: string }>
  startRestoreFromStaged: (
    staged: StagedBackupDescriptor,
    fileName: string,
    options: { withAnalytics?: boolean; afterReopen?: (db: Database, fileName: string) => Promise<void> | void },
  ) => Promise<'started' | 'busy'>
  restoreSetupUploadedBackup: (
    staged: StagedBackupDescriptor,
    fileName: string,
    afterReopen: (db: Database) => Promise<void> | void,
  ) => Promise<{ accepted: true }>
  getBackupStream?: (
    db: Database,
    timestamp: string,
    runtime: AppRuntime,
  ) => Promise<{ stream: Readable; byteSize: number; encrypted: boolean; fileName: string }>
  stageBackupSource?: (
    source: Readable,
    options: {
      password?: string
      onProgress?: (stage: 'decrypting' | 'extracting', doneBytes: number, totalBytes: number | null) => void
    },
  ) => Promise<StagedBackupDescriptor>
  assertStagedBackupContainsAdmin?: (staged: StagedBackupDescriptor) => Promise<void>
  restoreFromStaged?: (
    staged: StagedBackupDescriptor,
    fileName: string,
    options?: { withAnalytics?: boolean },
  ) => Promise<{ configApplied: boolean }>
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
  sectionChanges?: SectionChangeTable
  warmContent?: (og: OgWarmTarget) => void
  restore?: RestoreWorkflowPorts
  observability?: {
    startTraceRuntime?: (input: {
      resolution: import('@kobato/server/infra/trace/config').TraceConfigResolution
    }) => Promise<{ started: boolean; shutdown(): Promise<void>; forceFlush(): Promise<void> }>
    stopTraceRuntime?: () => Promise<void>
    syncObservabilityRetention?: (settings: BlogSettingsBundle | null) => Promise<void>
  }
  publicResources?: {
    generateFeeds?: (input: {
      db: Database
      scope: { category?: string; tag?: string }
      locale: import('@kobato/api/floor/i18n/locales').AppLocale
      settings: BlogSettingsBundle | null
    }) => Promise<{ rss: string; atom: string }>
    drawOpenGraph?: (
      input: { title: string; summary: string; cover: string },
      settings: BlogSettingsBundle | null,
    ) => Promise<Buffer>
    serveAvatar?: (input: {
      db: Database
      hash: string
      size: number
      settings: BlogSettingsBundle | null
    }) => Promise<{ kind: 'png'; buffer: Buffer } | { kind: 'redirect' }>
  }
}

export interface AppRuntimeOptions {
  handle: DatabaseHandle
  settingsStore?: SettingsStore
  initialSettings?: BlogSettingsBundle | null
  paths?: RuntimePaths
  dataDir?: string
  storage?: StorageRegistry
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
    options.storage ??
    (options.storageBackends === undefined
      ? defaultStorageRegistry
      : new StorageRegistry({
          getStorageDir: () => paths.storage,
          getS3Config: () => settingsStore.bundle()?.assets?.storage,
          backends: options.storageBackends,
        }))
  const rateLimits = options.rateLimits ?? new RateLimiterRegistry(() => settingsStore.bundle())
  const net: NetPorts = {
    fetch: options.net?.fetch ?? ((input, init) => globalThis.fetch(input, init)),
    dnsLookup: options.net?.dnsLookup ?? defaultDnsLookupPort,
    safeFetch: options.net?.safeFetch ?? defaultSafeFetchPort,
  }
  const mailResolve = createMailTransportResolver(options.mailTransportResolver)
  const jobRecorder = new JobRunRecorder(
    () => options.handle.db,
    (notice) => options.integrations?.jobFailureNotice?.(notice),
  )
  const jobHistory: JobHistorySink = options.jobHistory ?? jobRecorder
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
    jobRecorder,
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
      sectionChanges: options.integrations?.sectionChanges,
      restore: options.integrations?.restore,
      observability: options.integrations?.observability,
      publicResources: options.integrations?.publicResources,
      warmContent: options.integrations?.warmContent,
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

export function setProductionRuntime(runtime: AppRuntime): void {
  setActiveRuntime(runtime)
}

export function getProductionRuntime(): AppRuntime | null {
  return getActiveRuntime()
}

export function requireProductionRuntime(): AppRuntime {
  return requireActiveRuntime()
}

const defaultSafeFetchPort: typeof safeFetch = async (url, options) => {
  const { safeFetch: impl } = await import('@kobato/server/infra/safe-fetch')
  return impl(url, options)
}

const defaultDnsLookupPort: (host: string) => Promise<LookupAddress[]> = async (host) => {
  const dns = await import('node:dns/promises')
  return dns.lookup(host, { all: true })
}

export function runtimeSettings() {
  return getActiveRuntime()?.settings ?? getProcessSettingsStore()
}
