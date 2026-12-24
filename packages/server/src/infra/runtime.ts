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

export interface DatabaseLifecycle {
  drain(): Promise<void> | void
  prepareForSwap(): Promise<void> | void
  reopenAfterSwap(): Promise<Database>
  complete(success: boolean, error?: Error): Promise<void>
}

export interface AppRuntime {
  db: Database
  settings: SettingsReader
  secrets: RuntimeSecrets
  database: DatabaseLifecycle
}

let activeRuntime: AppRuntime | null = null

export function setActiveRuntime(runtime: AppRuntime): void {
  activeRuntime = runtime
}

export function getActiveRuntime(): AppRuntime | null {
  return activeRuntime
}

export function getAppRuntime(): AppRuntime {
  if (activeRuntime === null) {
    throw new Error('AppRuntime has not been assembled — call bootDatabase() first')
  }
  return activeRuntime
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
