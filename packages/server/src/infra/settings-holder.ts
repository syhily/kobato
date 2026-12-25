import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { DEFAULT_LOCALE } from '@kobato/api/floor/i18n/locales'
import { buildAppSnapshot, type AppSnapshot } from '@kobato/server/floor/settings/app-localization'
import { runtimeSingleton } from '@kobato/server/infra/dev-host-state'

export interface BlogSettingsSnapshot {
  bundle: BlogSettingsBundle | null
  revision: string
}

export interface SettingsReader {
  bundle(): BlogSettingsBundle | null
  snapshot(): BlogSettingsSnapshot
  locale(): AppLocale
  section<K extends keyof BlogSettingsBundle>(key: K): NonNullable<BlogSettingsBundle[K]>
}

export interface SettingsStore extends SettingsReader {
  write(value: BlogSettingsBundle | null | undefined): BlogSettingsBundle | null
  hydrate(value: BlogSettingsBundle | null): Promise<BlogSettingsBundle | null>
  readHydration(): Promise<BlogSettingsBundle | null> | undefined
  writeHydration(promise: Promise<BlogSettingsBundle | null> | undefined): void
}

const NOT_HYDRATED_MESSAGE =
  'Blog settings have not been hydrated yet. The install gate should have intercepted this request.'

export function createSettingsStore(initial: BlogSettingsBundle | null = null): SettingsStore {
  let revisionSeq = 0
  let current: BlogSettingsBundle | null = initial
  let currentRevision = `boot:${String(revisionSeq)}`
  let hydration: Promise<BlogSettingsBundle | null> | undefined

  const store: SettingsStore = {
    bundle: () => current,
    snapshot: () => ({ bundle: current, revision: currentRevision }),
    locale: () => current?.siteIdentity?.locale ?? DEFAULT_LOCALE,
    section(key) {
      const value = current?.[key]
      if (value === null || value === undefined) {
        throw new Error(`Settings section '${key}' is not hydrated`)
      }
      return value
    },
    write(value) {
      revisionSeq += 1
      current = value ?? null
      currentRevision = `boot:${String(revisionSeq)}`
      return current
    },
    hydrate(value) {
      hydration = Promise.resolve(store.write(value))
      return hydration
    },
    readHydration: () => hydration,
    writeHydration: (promise) => {
      hydration = promise
    },
  }
  return store
}

const processStoreSlot = runtimeSingleton<{ store: SettingsStore }>(
  'infra.settings-holder.process-store',
  () => ({ store: createSettingsStore(null) }),
  (value): value is { store: SettingsStore } => typeof value === 'object' && value !== null && 'store' in value,
)

export function getProcessSettingsStore(): SettingsStore {
  return processStoreSlot.store
}

export function getBlogSettingsBundleSync(): BlogSettingsBundle | null {
  return processStoreSlot.store.bundle()
}

export function getBlogSettingsSnapshotSync(): BlogSettingsSnapshot {
  return processStoreSlot.store.snapshot()
}

export function getSettingsReader(): SettingsReader {
  return processStoreSlot.store
}

export function requireBlogSettingsBundle(): BlogSettingsBundle {
  const bundle = processStoreSlot.store.bundle()
  if (bundle === null) {
    throw new Error(NOT_HYDRATED_MESSAGE)
  }
  return bundle
}

export function captureAppSnapshot(): AppSnapshot {
  return buildAppSnapshot(processStoreSlot.store.snapshot())
}

export function createLazyAppSnapshot(store: SettingsStore = processStoreSlot.store): () => AppSnapshot {
  let captured: AppSnapshot | null = null
  return () => {
    captured ??= buildAppSnapshot(store.snapshot())
    return captured
  }
}

export interface BlogSettingsSnapshotSlot {
  read: () => BlogSettingsBundle | null
  readSnapshot: () => BlogSettingsSnapshot
  write: (value: BlogSettingsBundle | null | undefined) => void
  readHydration: () => Promise<BlogSettingsBundle | null> | undefined
  writeHydration: (value: Promise<BlogSettingsBundle | null> | undefined) => void
}

export const BLOG_SETTINGS_SNAPSHOT_SLOT: BlogSettingsSnapshotSlot = {
  read: () => getProcessSettingsStore().bundle(),
  readSnapshot: () => getProcessSettingsStore().snapshot(),
  write: (value) => {
    getProcessSettingsStore().write(value)
  },
  readHydration: () => getProcessSettingsStore().readHydration(),
  writeHydration: (value) => {
    getProcessSettingsStore().writeHydration(value)
  },
}
