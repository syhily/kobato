import type { EnrichedAccessEvent } from '@kobato/db/duckdb/access-events'
import type { AnalyticsWriter } from '@kobato/db/duckdb/connection'
import type { DeviceEnvServerRow } from '@kobato/db/duckdb/device-env'

import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { appendAccessEvents } from '@kobato/db/duckdb/access-events'
import { appendDeviceEnvServerRows } from '@kobato/db/duckdb/device-env'
import { runInAnalyticsWriterTransaction } from '@kobato/db/duckdb/transaction'
import { randomUUID } from 'node:crypto'

import { ANALYTICS_DEAD_LETTER_PATH } from '../../../infra/data-paths'
import { getBatcher, registerBatcher, requireBatcher } from '../../../infra/db/batcher-registry'
import {
  deserializeDeadLetterJsonLine,
  type FlushResult,
  InsertBatcher,
  replayDeadLetter as replayFromInfra,
  serializeDeadLetterJsonLines,
  writeDeadLetter,
} from '../../../infra/db/insert-batcher'
import { getLogger } from '../../../infra/logger'
import { CallbackSlot, sharedInstance } from '../../../infra/shared-instance'

const BATCHER_NAME = 'AccessLogBatcher'

export interface AccessLogItem {
  event: EnrichedAccessEvent
  envServer: DeviceEnvServerRow | null
}

function deadLetterPath(): string {
  return ANALYTICS_DEAD_LETTER_PATH
}

function parseRevivedDate(value: unknown): Date | null {
  if (typeof value !== 'number' && typeof value !== 'string') {
    return null
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function strOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function numOrNull(value: unknown): number | null {
  return typeof value === 'number' ? value : null
}

function reviveEventTimestamp(raw: Record<string, unknown>): EnrichedAccessEvent | null {
  const ts = parseRevivedDate(raw.ts)
  if (ts === null || typeof raw.path !== 'string' || typeof raw.visitorHash !== 'string') {
    return null
  }
  return {
    eventId: typeof raw.eventId === 'string' && raw.eventId !== '' ? raw.eventId : randomUUID(),
    ts,
    visitorHash: raw.visitorHash,
    path: raw.path,
    entityType: raw.entityType === 'post' || raw.entityType === 'page' ? raw.entityType : null,
    entityId: numOrNull(raw.entityId),
    referer: strOrNull(raw.referer),
    refererHost: strOrNull(raw.refererHost),
    country: strOrNull(raw.country),
    region: strOrNull(raw.region),
    city: strOrNull(raw.city),
    latitude: numOrNull(raw.latitude),
    longitude: numOrNull(raw.longitude),
    timezone: strOrNull(raw.timezone),
    language: strOrNull(raw.language),
    ua: strOrNull(raw.ua),
    browser: strOrNull(raw.browser),
    browserType: strOrNull(raw.browserType),
    os: strOrNull(raw.os),
    device: strOrNull(raw.device),
    deviceType: strOrNull(raw.deviceType),
    isBot: raw.isBot === true,
  }
}

function reviveEnvServerTimestamp(raw: unknown): DeviceEnvServerRow | null {
  if (!isRecord(raw)) {
    return null
  }
  const timestamp = parseRevivedDate(raw.timestamp)
  if (
    timestamp === null ||
    typeof raw.eventId !== 'string' ||
    typeof raw.uaFullVersion !== 'string' ||
    typeof raw.platform !== 'string'
  ) {
    return null
  }
  return {
    eventId: raw.eventId,
    timestamp,
    uaFullVersion: raw.uaFullVersion,
    platform: raw.platform,
    platformVersion: strOrNull(raw.platformVersion) ?? '',
    model: strOrNull(raw.model) ?? '',
    mobile: typeof raw.mobile === 'boolean' ? raw.mobile : null,
    brands: strOrNull(raw.brands) ?? '',
    arch: strOrNull(raw.arch) ?? '',
    bitness: strOrNull(raw.bitness) ?? '',
    formFactors: strOrNull(raw.formFactors) ?? '',
    acceptLanguage: strOrNull(raw.acceptLanguage) ?? '',
  }
}

function deserializeFromDeadLetter(line: string): AccessLogItem | null {
  return deserializeDeadLetterJsonLine(line, (raw) => {
    if (isRecord(raw.event)) {
      const event = reviveEventTimestamp(raw.event)
      if (event === null) {
        return null
      }
      const envServer =
        raw.envServer === null || raw.envServer === undefined ? null : reviveEnvServerTimestamp(raw.envServer)
      return { event, envServer }
    }
    const event = reviveEventTimestamp(raw)
    if (event === null) {
      return null
    }
    event.eventId = randomUUID()
    return { event, envServer: null }
  })
}

const writerSlot = sharedInstance(
  'domains/analytics.access-log-batcher.writer',
  () => new CallbackSlot<() => AnalyticsWriter>(),
)

export function wireAccessLogBatcher(deps: { getWriter: () => AnalyticsWriter }): void {
  writerSlot.set(deps.getWriter)
}

function requireWriter(): AnalyticsWriter {
  return writerSlot.require('AccessLogBatcher used before wireAccessLogBatcher')()
}

class AccessLogBatcher extends InsertBatcher<AccessLogItem, AnalyticsWriter> {
  constructor() {
    super({ flushIntervalMs: 1000, flushThreshold: 100 }, 'analytics.batcher', requireWriter)
  }

  protected async insertBatch(writer: AnalyticsWriter, items: AccessLogItem[]): Promise<void> {
    if (items.length === 0) {
      return
    }
    await runInAnalyticsWriterTransaction(writer, async () => {
      await appendAccessEvents(
        writer,
        items.map((item) => item.event),
      )
      const envRows = items.flatMap((item) => (item.envServer === null ? [] : [item.envServer]))
      if (envRows.length > 0) {
        await appendDeviceEnvServerRows(writer, envRows)
      }
    })
  }

  protected async onInsertFailed(items: AccessLogItem[]): Promise<FlushResult> {
    await writeDeadLetter(items, serializeDeadLetterJsonLines, deadLetterPath(), this.log)
    return { committed: 0, deadLettered: items.length }
  }
}

registerBatcher(BATCHER_NAME, () => new AccessLogBatcher(), {
  replayDeadLetter: () => replayDeadLetterAccessLog(),
})

export function pushAccessEvent(item: AccessLogItem): void {
  requireBatcher<AccessLogBatcher>(BATCHER_NAME).push(item)
}

export function flushAccessLog(): Promise<FlushResult> {
  const batcher = getBatcher<AccessLogBatcher>(BATCHER_NAME)
  if (!batcher) {
    return Promise.resolve({ committed: 0, deadLettered: 0 })
  }
  return batcher.flush()
}

export async function replayDeadLetterAccessLog(path?: string): Promise<{ replayed: number; failed: number }> {
  const batcher = requireBatcher<AccessLogBatcher>(BATCHER_NAME)
  return replayFromInfra(
    path ?? deadLetterPath(),
    deserializeFromDeadLetter,
    (items) => batcher.ingest(items),
    getLogger('analytics.batcher'),
  )
}
