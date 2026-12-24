import type { AnalyticsHandle, AnalyticsReader } from '@kobato/db/duckdb/connection'
import type { Database } from '@kobato/db/sqlite/database'

import { runAnalyticsBlobMigrationAtBoot } from '@kobato/db/duckdb/blob-migration'
import { checkpointAnalyticsDatabase, closeAnalyticsDatabase, openAnalyticsDatabase } from '@kobato/db/duckdb/database'
import { runAccessLogRetention } from '@kobato/db/duckdb/maintenance'
import { ManagedEngine } from '@kobato/server/bootstrap/managed-engine'
import { wireAnalyticsQueryTelemetry } from '@kobato/server/domains/analytics/services/analytics-sql'
import { accessLogBatcherToken, wireAccessLogBatcher } from '@kobato/server/domains/analytics/services/batcher'
import {
  deviceEnvBeaconBatcherToken,
  wireDeviceEnvBeaconBatcher,
} from '@kobato/server/domains/analytics/services/env-beacon'
import { getBatcher } from '@kobato/server/infra/db/batcher-registry'
import { resolveAnalyticsPath, resolveMigrationsRoot } from '@kobato/server/infra/db/paths'
import { registerJob } from '@kobato/server/infra/job-registry'
import { nextDailyMaintenanceDelayMs } from '@kobato/server/infra/job-timing'
import { getLogger } from '@kobato/server/infra/logger'
import { registerProductStateReset } from '@kobato/server/infra/test-state'
import { copyFile } from 'node:fs/promises'

const engine = new ManagedEngine<AnalyticsHandle>(
  {
    open: () => {
      const migrationsRoot = resolveMigrationsRoot()
      return openAnalyticsDatabase(resolveAnalyticsPath(), {
        migrationsRoot: migrationsRoot ?? undefined,
        logger: getLogger('analytics.duckdb'),
      })
    },
    close: closeAnalyticsDatabase,
    isHandle: isDuckDbEngine,
  },
  'analyticsHandle',
)

wireAccessLogBatcher({ getWriter: () => engine.get().writer })
wireDeviceEnvBeaconBatcher({ getWriter: () => engine.get().writer })

let analyticsMutationLock: Promise<void> = Promise.resolve()

async function withAnalyticsMutationLock<T>(fn: () => Promise<T>): Promise<T> {
  const previous = analyticsMutationLock
  let release!: () => void
  analyticsMutationLock = new Promise<void>((resolve) => {
    release = resolve
  })
  await previous
  try {
    return await fn()
  } finally {
    release()
  }
}

export async function runAnalyticsMaintenance(): Promise<void> {
  const handle = engine.peek()
  if (handle === null) {
    return
  }
  await withAnalyticsMutationLock(() => runAccessLogRetention(handle, getLogger('analytics.maintenance')))
}

const analyticsMaintenanceJob = registerJob({
  name: 'analytics.maintenance',
  task: { key: 'analytics-retention', recordHistory: true },
  nextDelayMs: nextDailyMaintenanceDelayMs,
  run: runAnalyticsMaintenance,
})

export async function initAnalyticsDatabase(db: Database): Promise<void> {
  wireAnalyticsQueryTelemetry()
  await engine.init()
  await withAnalyticsMutationLock(() =>
    runAnalyticsBlobMigrationAtBoot(db, engine.get(), getLogger('analytics.blob-migration')),
  )
  analyticsMaintenanceJob.reschedule()
}

export function getAnalyticsHandle(): AnalyticsHandle {
  return engine.get()
}

export function __adoptAnalyticsHandleForTests(handle: AnalyticsHandle): void {
  engine.adopt(handle)
}

export function __resetAnalyticsEngineForTests(): void {
  engine.reset()
}

registerProductStateReset(__resetAnalyticsEngineForTests)

export function getAnalyticsReader(): AnalyticsReader {
  return getAnalyticsHandle().reader
}

export async function snapshotAnalyticsTo(stagingPath: string): Promise<boolean> {
  const handle = getAnalyticsHandle()
  if (handle.inMemory) {
    return false
  }
  return withAnalyticsMutationLock(async () => {
    const batchers = [getBatcher(accessLogBatcherToken), getBatcher(deviceEnvBeaconBatcherToken)]
    for (const batcher of batchers) {
      await batcher?.pause?.()
    }
    try {
      await checkpointAnalyticsDatabase(handle)
      await copyFile(handle.path, stagingPath)
    } finally {
      for (const batcher of batchers) {
        batcher?.resume?.()
      }
    }
    return true
  })
}

export async function closeAnalyticsForRestore(): Promise<void> {
  analyticsMaintenanceJob.stop()
  await engine.closeForSwap()
}

function isDuckDbEngine(value: unknown): value is AnalyticsHandle {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  return 'instance' in value && 'writer' in value && 'reader' in value && 'path' in value
}
