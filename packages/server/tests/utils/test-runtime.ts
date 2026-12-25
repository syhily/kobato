import { openDatabase } from '@kobato/db/sqlite/database'
import { BUILTIN_JOBS } from '@kobato/server/bootstrap/jobs-catalog'
import {
  createAppRuntime,
  getProductionRuntime,
  setProductionRuntime,
  type AppRuntime,
} from '@kobato/server/infra/runtime'
import { getProcessSettingsStore } from '@kobato/server/infra/settings-holder'

export function getTestRuntime(): AppRuntime {
  const existing = getProductionRuntime()
  if (existing !== null) {
    return existing
  }
  const created = createAppRuntime({
    handle: openDatabase(':memory:'),
    settingsStore: getProcessSettingsStore(),
    jobDefinitions: BUILTIN_JOBS,
  })
  setProductionRuntime(created)
  return created
}

export function getSharedTestStorageRegistry() {
  return getTestRuntime().storage
}
