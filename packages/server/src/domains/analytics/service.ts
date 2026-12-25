import type { EntityTarget } from '@kobato/db/sqlite/target'

import { incrementMetricPvBatch } from '@kobato/db/sqlite/operations/system/metric'
import { targetKey } from '@kobato/db/sqlite/target'
import { getActiveRuntime } from '@kobato/server/infra/active-runtime'
import { CounterBatchQueue } from '@kobato/server/infra/batch-queue'
import { registerTaskQueue, requireTaskQueue } from '@kobato/server/infra/task-queue-registry'

const pageViewQueueToken = registerTaskQueue(
  'PageViewBatcher',
  () =>
    new CounterBatchQueue({ flushIntervalMs: 60_000, flushThreshold: 50 }, 'metrics.batcher', (deltas) => {
      const runtime = getActiveRuntime()
      if (runtime === null) {
        throw new Error('No active runtime available to flush page view metrics')
      }
      return incrementMetricPvBatch(runtime.db, deltas)
    }),
)

export function bumpPageView(target: EntityTarget): void {
  requireTaskQueue(pageViewQueueToken).increment(targetKey(target))
}

export function pendingViewDelta(target: EntityTarget): number {
  return requireTaskQueue(pageViewQueueToken).pendingDelta(targetKey(target))
}

export function drainPageViews(): Promise<void> {
  return requireTaskQueue(pageViewQueueToken).drain()
}
