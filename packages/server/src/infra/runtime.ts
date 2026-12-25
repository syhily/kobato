import type { Database } from '@kobato/db/sqlite/database'
import type { SettingsReader } from '@kobato/server/infra/settings-holder'

import { runtimeSingleton } from '@kobato/server/infra/dev-host-state'
import { getSettingsReader } from '@kobato/server/infra/settings-holder'

interface RuntimeSecrets {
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

interface ActiveRuntimeSlot {
  current: AppRuntime | null
}

const activeRuntimeSlot = runtimeSingleton<ActiveRuntimeSlot>(
  'infra.runtime.active',
  (): ActiveRuntimeSlot => ({ current: null }),
  (value): value is ActiveRuntimeSlot => typeof value === 'object' && value !== null && 'current' in value,
)

export function setActiveRuntime(runtime: AppRuntime): void {
  activeRuntimeSlot.current = runtime
}

export function getActiveRuntime(): AppRuntime | null {
  return activeRuntimeSlot.current
}

export function runtimeSettings(): SettingsReader {
  return activeRuntimeSlot.current?.settings ?? getSettingsReader()
}
