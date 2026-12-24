import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'

export interface SettingsReader {
  bundle(): BlogSettingsBundle | null
  section<K extends keyof BlogSettingsBundle>(key: K): NonNullable<BlogSettingsBundle[K]>
}

export interface RuntimeSecrets {
  sessionSecret: readonly string[]
  encryptionKey: string
}

export interface AppRuntime {
  db: Database
  settings: SettingsReader
  secrets: RuntimeSecrets
}

export function createSettingsReader(readBundle: () => BlogSettingsBundle | null): SettingsReader {
  return {
    bundle: readBundle,
    section(key) {
      const value = readBundle()?.[key]
      if (value === null || value === undefined) {
        throw new Error(`Settings section '${key}' is not hydrated`)
      }
      return value
    },
  }
}
