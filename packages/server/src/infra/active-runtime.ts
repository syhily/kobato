import type { AppRuntime } from '@kobato/server/infra/runtime'

let activeRuntime: AppRuntime | null = null

export function setActiveRuntime(runtime: AppRuntime | null): void {
  activeRuntime = runtime
}

export function getActiveRuntime(): AppRuntime | null {
  return activeRuntime
}

export function requireActiveRuntime(): AppRuntime {
  if (activeRuntime === null) {
    throw new Error('AppRuntime is not initialized')
  }
  return activeRuntime
}
