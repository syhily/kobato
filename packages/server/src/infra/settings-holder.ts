import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { buildAppSnapshot, type AppSnapshot } from '@kobato/server/floor/settings/app-localization'

type Storage = Readonly<{
  blogSettingsSnapshot: BlogSettingsBundle | null
  blogSettingsRevision: string
  blogSettingsRevisionSeq: number
  blogSettingsHydration: Promise<BlogSettingsBundle | null> | undefined
}>

export interface BlogSettingsSnapshot {
  bundle: BlogSettingsBundle | null
  revision: string
}

function createBootId(): string {
  const crypto = globalThis.crypto
  if (typeof crypto?.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

const BOOT_ID = createBootId()
const REVISION_SEQ_WIDTH = 10

function revisionToken(seq: number): string {
  return `${BOOT_ID}:${String(seq).padStart(REVISION_SEQ_WIDTH, '0')}`
}

let storage: Storage = Object.freeze({
  blogSettingsSnapshot: null,
  blogSettingsRevision: revisionToken(0),
  blogSettingsRevisionSeq: 0,
  blogSettingsHydration: undefined,
})

function setStorage(partial: Partial<Storage>): void {
  storage = Object.freeze({ ...storage, ...partial })
}

export interface BlogSettingsSnapshotSlot {
  read: () => BlogSettingsBundle | null
  readSnapshot: () => BlogSettingsSnapshot
  write: (value: BlogSettingsBundle | null | undefined) => void
  readHydration: () => Promise<BlogSettingsBundle | null> | undefined
  writeHydration: (value: Promise<BlogSettingsBundle | null> | undefined) => void
}

export const BLOG_SETTINGS_SNAPSHOT_SLOT: BlogSettingsSnapshotSlot = {
  read: () => storage.blogSettingsSnapshot,
  readSnapshot: () => ({ bundle: storage.blogSettingsSnapshot, revision: storage.blogSettingsRevision }),
  write: (value) => {
    const seq = storage.blogSettingsRevisionSeq + 1
    setStorage({
      blogSettingsSnapshot: value ?? null,
      blogSettingsRevision: revisionToken(seq),
      blogSettingsRevisionSeq: seq,
    })
  },
  readHydration: () => storage.blogSettingsHydration,
  writeHydration: (value) => {
    setStorage({ blogSettingsHydration: value })
  },
}

export function getBlogSettingsBundleSync(): BlogSettingsBundle | null {
  return BLOG_SETTINGS_SNAPSHOT_SLOT.read()
}

export function getBlogSettingsSnapshotSync(): BlogSettingsSnapshot {
  return BLOG_SETTINGS_SNAPSHOT_SLOT.readSnapshot()
}

const NOT_HYDRATED_MESSAGE =
  'Blog settings have not been hydrated yet. The install gate should have intercepted this request.'

export function requireBlogSettingsBundle(): BlogSettingsBundle {
  const bundle = getBlogSettingsBundleSync()
  if (bundle === null) {
    throw new Error(NOT_HYDRATED_MESSAGE)
  }
  return bundle
}

export function requireSettingsSection<K extends keyof BlogSettingsBundle>(
  section: K,
  bundle?: BlogSettingsBundle | null,
): NonNullable<BlogSettingsBundle[K]> {
  return requireBlogSettingsSection(section, bundle === undefined ? requireBlogSettingsBundle() : bundle)
}

export function captureAppSnapshot(): AppSnapshot {
  return buildAppSnapshot(getBlogSettingsSnapshotSync())
}

export function createLazyAppSnapshot(): () => AppSnapshot {
  let captured: AppSnapshot | null = null
  return () => {
    captured ??= captureAppSnapshot()
    return captured
  }
}
