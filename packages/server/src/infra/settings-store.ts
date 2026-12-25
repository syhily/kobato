import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { DEFAULT_LOCALE } from '@kobato/api/floor/i18n/locales'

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

const REVISION_SEQ_WIDTH = 10

function createBootId(): string {
  const crypto = globalThis.crypto
  if (typeof crypto?.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function createSettingsStore(initial: BlogSettingsBundle | null = null): SettingsStore {
  const bootId = createBootId()
  let revisionSeq = 0
  let current: BlogSettingsBundle | null = initial
  let currentRevision = `${bootId}:${String(0).padStart(REVISION_SEQ_WIDTH, '0')}`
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
      currentRevision = `${bootId}:${String(revisionSeq).padStart(REVISION_SEQ_WIDTH, '0')}`
      return current
    },
    hydrate(value) {
      const written = store.write(value)
      hydration = Promise.resolve(written)
      return hydration
    },
    readHydration: () => hydration,
    writeHydration: (promise) => {
      hydration = promise
    },
  }
  return store
}
