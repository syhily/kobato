import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { ObservabilitySettingsSlice } from '@kobato/server/domains/observability/config'
import type { O2StreamType } from '@kobato/server/domains/observability/o2-client'

import { isObservabilityConnectionVerified } from '@kobato/server/domains/observability/connection'
import { createO2Client, O2ClientError } from '@kobato/server/domains/observability/o2-client'
import { TRACE_LOG_STREAM } from '@kobato/server/floor/settings/telemetry/logs'
import { isTraceMetricStreamName } from '@kobato/server/floor/settings/telemetry/metrics'
import { RUM_STREAM_NAME } from '@kobato/server/floor/settings/telemetry/pipeline'
import { getLogger } from '@kobato/server/infra/logger'
import { createTaskQueue } from '@kobato/server/infra/task-queue'

const log = getLogger('observability.retention')

const STREAM_TYPES: readonly O2StreamType[] = ['logs', 'traces', 'metrics']

const TRACES_STREAM = 'default'

export function isKobatoOwnedStream(name: string): boolean {
  return (
    name === RUM_STREAM_NAME || name === TRACES_STREAM || name === TRACE_LOG_STREAM || isTraceMetricStreamName(name)
  )
}

async function applyRetention(
  site: ObservabilitySettingsSlice,
  retentionDays: number,
  makeClient: typeof createO2Client = createO2Client,
): Promise<number> {
  const client = makeClient({
    endpoint: site.endpoint,
    organization: site.organization,
    username: site.username,
    password: site.password ?? '',
  })
  let applied = 0
  for (const type of STREAM_TYPES) {
    const streams = await client.listStreams(type)
    for (const stream of streams) {
      if (!isKobatoOwnedStream(stream.name) || stream.retentionDays === retentionDays) {
        continue
      }
      await client.setStreamRetention(stream.name, type, retentionDays)
      applied += 1
    }
  }
  return applied
}

const retentionQueue = createTaskQueue()

async function sync(settings: BlogSettingsBundle | null, makeClient?: typeof createO2Client): Promise<void> {
  const site = settings?.observability?.observability ?? null
  if (site === null || !isObservabilityConnectionVerified(site) || site.retentionDays <= 0) {
    return
  }
  const applied = await applyRetention(site, site.retentionDays, makeClient)
  if (applied > 0) {
    log.info('OpenObserve stream retention applied', { retentionDays: site.retentionDays, streams: applied })
  }
}

export function syncObservabilityRetention(
  settings: BlogSettingsBundle | null,
  makeClient?: typeof createO2Client,
): Promise<void> {
  return retentionQueue
    .enqueue(() => sync(settings, makeClient))
    .catch((error: unknown) => {
      if (error instanceof O2ClientError) {
        log.warn('OpenObserve stream retention sync failed; the configured policy is retried on the next pass', {
          kind: error.kind,
          operation: error.operation,
          status: error.status,
        })
        return
      }
      log.warn('OpenObserve stream retention sync failed; the configured policy is retried on the next pass', {
        error: error instanceof Error ? error.name : typeof error,
      })
    })
}

export function clearObservabilityRetentionQueue(): void {
  retentionQueue.clear()
}
