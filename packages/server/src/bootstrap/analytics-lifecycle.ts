import type { AnalyticsHandle, AnalyticsReader } from '@kobato/db/duckdb/connection'
import type { Database } from '@kobato/db/sqlite/database'
import type { JobDefinition } from '@kobato/server/infra/job-scheduler'

import { runAnalyticsBlobMigrationAtBoot } from '@kobato/db/duckdb/blob-migration'
import { checkpointAnalyticsDatabase, closeAnalyticsDatabase, openAnalyticsDatabase } from '@kobato/db/duckdb/database'
import { runAccessLogRetention } from '@kobato/db/duckdb/maintenance'
import { ManagedEngine } from '@kobato/server/bootstrap/managed-engine'
import { wireAnalyticsQueryTelemetry } from '@kobato/server/domains/analytics/analytics-sql'
import { accessLogQueueToken, wireAccessLogBatcher } from '@kobato/server/domains/analytics/batcher'
import { deviceEnvQueueToken, wireDeviceEnvBeaconBatcher } from '@kobato/server/domains/analytics/env-beacon'
import { resolveAnalyticsPath, resolveMigrationsRoot } from '@kobato/server/infra/db/paths'
import { nextDailyMaintenanceDelayMs } from '@kobato/server/infra/job-timing'
import { getLogger } from '@kobato/server/infra/logger'
import { requireProductionRuntime } from '@kobato/server/infra/runtime'
import { pauseTaskQueues, resumeTaskQueues } from '@kobato/server/infra/task-queue-registry'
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

export const analyticsMaintenanceJobDefinition: JobDefinition = {
  name: 'analytics.maintenance',
  task: { key: 'analytics-retention', recordHistory: true },
  nextDelayMs: ({ settings }) => nextDailyMaintenanceDelayMs(settings.bundle()?.siteIdentity?.timeZone ?? 'UTC'),
  run: runAnalyticsMaintenance,
}

export async function initAnalyticsDatabase(db: Database): Promise<void> {
  wireAnalyticsQueryTelemetry()
  await engine.init()
  await withAnalyticsMutationLock(() =>
    runAnalyticsBlobMigrationAtBoot(db, engine.get(), getLogger('analytics.blob-migration')),
  )
  requireProductionRuntime().jobs.reschedule('analytics.maintenance')
}

function getAnalyticsHandle(): AnalyticsHandle {
  return engine.get()
}

export function adoptAnalyticsHandle(handle: AnalyticsHandle): void {
  engine.adopt(handle)
}

export function resetAnalyticsEngine(): void {
  engine.reset()
}

export function getAnalyticsReader(): AnalyticsReader {
  return getAnalyticsHandle().reader
}

export async function snapshotAnalyticsTo(stagingPath: string): Promise<boolean> {
  const handle = getAnalyticsHandle()
  if (handle.inMemory) {
    return false
  }
  return withAnalyticsMutationLock(async () => {
    const tokens = [accessLogQueueToken, deviceEnvQueueToken]
    await pauseTaskQueues(tokens)
    try {
      await checkpointAnalyticsDatabase(handle)
      await copyFile(handle.path, stagingPath)
    } finally {
      resumeTaskQueues(tokens)
    }
    return true
  })
}

export async function closeAnalyticsForRestore(): Promise<void> {
  requireProductionRuntime().jobs.stop('analytics.maintenance')
  await engine.closeForSwap()
}

function isDuckDbEngine(value: unknown): value is AnalyticsHandle {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  return 'instance' in value && 'writer' in value && 'reader' in value && 'path' in value
}
