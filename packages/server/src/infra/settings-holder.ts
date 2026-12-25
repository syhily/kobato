import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { buildAppSnapshot, type AppSnapshot } from '@kobato/server/floor/settings/app-localization'
import { runtimeSingleton } from '@kobato/server/infra/dev-host-state'
import { createSettingsStore, type SettingsStore } from '@kobato/server/infra/settings-store'

const NOT_HYDRATED_MESSAGE =
  'Blog settings have not been hydrated yet. The install gate should have intercepted this request.'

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

export function getBlogSettingsSnapshotSync(): ReturnType<SettingsStore['snapshot']> {
  return processStoreSlot.store.snapshot()
}

export function getSettingsReader(): ReturnType<typeof getProcessSettingsStore> {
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

export const BLOG_SETTINGS_SNAPSHOT_SLOT = {
  read: () => processStoreSlot.store.bundle(),
  readSnapshot: () => processStoreSlot.store.snapshot(),
  write: (value: BlogSettingsBundle | null | undefined) => {
    processStoreSlot.store.write(value)
  },
  readHydration: () => processStoreSlot.store.readHydration(),
  writeHydration: (value: Promise<BlogSettingsBundle | null> | undefined) => {
    processStoreSlot.store.writeHydration(value)
  },
}
