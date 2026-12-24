import type { EnrichedAccessEvent } from '@kobato/db/duckdb/access-events'
import type { AnalyticsWriter } from '@kobato/db/duckdb/connection'
import type { DeviceEnvServerRow } from '@kobato/db/duckdb/device-env'

import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { appendAccessEvents } from '@kobato/db/duckdb/access-events'
import { appendDeviceEnvServerRows } from '@kobato/db/duckdb/device-env'
import { runInAnalyticsWriterTransaction } from '@kobato/db/duckdb/transaction'
import { ANALYTICS_DEAD_LETTER_PATH } from '@kobato/server/infra/data-paths'
import { getBatcher, registerBatcher, requireBatcher } from '@kobato/server/infra/db/batcher-registry'
import {
  booleanOrFalse,
  booleanOrNull,
  dateOrUndefined,
  nonEmptyStringOrUuid,
  numberOrNull,
  oneOfOrNull,
  stringOrEmpty,
  stringOrNull,
} from '@kobato/server/infra/db/field-decoder'
import {
  deserializeDeadLetterJsonLine,
  type FlushResult,
  InsertBatcher,
  replayDeadLetter as replayFromInfra,
  serializeDeadLetterJsonLines,
  writeDeadLetter,
} from '@kobato/server/infra/db/insert-batcher'
import { getLogger } from '@kobato/server/infra/logger'
import { CallbackSlot, defineSharedInstance, sharedInstance } from '@kobato/server/infra/shared-instance'

const BATCHER_NAME = 'AccessLogBatcher'

export interface AccessLogItem {
  event: EnrichedAccessEvent
  envServer: DeviceEnvServerRow | null
}

function reviveEvent(raw: Record<string, unknown>): EnrichedAccessEvent | null {
  const ts = dateOrUndefined(raw.ts)
  if (ts === undefined || typeof raw.path !== 'string' || typeof raw.visitorHash !== 'string') {
    return null
  }
  return {
    eventId: nonEmptyStringOrUuid(raw.eventId),
    ts,
    visitorHash: raw.visitorHash,
    path: raw.path,
    entityType: oneOfOrNull(['post', 'page'] as const, raw.entityType),
    entityId: numberOrNull(raw.entityId),
    referer: stringOrNull(raw.referer),
    refererHost: stringOrNull(raw.refererHost),
    country: stringOrNull(raw.country),
    region: stringOrNull(raw.region),
    city: stringOrNull(raw.city),
    latitude: numberOrNull(raw.latitude),
    longitude: numberOrNull(raw.longitude),
    timezone: stringOrNull(raw.timezone),
    language: stringOrNull(raw.language),
    ua: stringOrNull(raw.ua),
    browser: stringOrNull(raw.browser),
    browserType: stringOrNull(raw.browserType),
    os: stringOrNull(raw.os),
    device: stringOrNull(raw.device),
    deviceType: stringOrNull(raw.deviceType),
    isBot: booleanOrFalse(raw.isBot),
  }
}

function reviveEnvServer(value: unknown): DeviceEnvServerRow | null {
  if (!isRecord(value)) {
    return null
  }
  const timestamp = dateOrUndefined(value.timestamp)
  if (
    timestamp === undefined ||
    typeof value.eventId !== 'string' ||
    typeof value.uaFullVersion !== 'string' ||
    typeof value.platform !== 'string'
  ) {
    return null
  }
  return {
    eventId: value.eventId,
    timestamp,
    uaFullVersion: value.uaFullVersion,
    platform: value.platform,
    platformVersion: stringOrEmpty(value.platformVersion),
    model: stringOrEmpty(value.model),
    mobile: booleanOrNull(value.mobile),
    brands: stringOrEmpty(value.brands),
    arch: stringOrEmpty(value.arch),
    bitness: stringOrEmpty(value.bitness),
    formFactors: stringOrEmpty(value.formFactors),
    acceptLanguage: stringOrEmpty(value.acceptLanguage),
  }
}

function deserializeFromDeadLetter(line: string): AccessLogItem | null {
  return deserializeDeadLetterJsonLine(line, (raw) => {
    if (isRecord(raw.event)) {
      const event = reviveEvent(raw.event)
      return event === null ? null : { event, envServer: reviveEnvServer(raw.envServer) }
    }
    const event = reviveEvent({ ...raw, eventId: '' })
    return event === null ? null : { event, envServer: null }
  })
}

function deadLetterPath(): string {
  return ANALYTICS_DEAD_LETTER_PATH
}

const accessLogWriterKey = defineSharedInstance<CallbackSlot<() => AnalyticsWriter>>(
  'domains/analytics.access-log-batcher.writer',
)
const writerSlot = sharedInstance(accessLogWriterKey, () => new CallbackSlot<() => AnalyticsWriter>())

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

export const accessLogBatcherToken = registerBatcher(BATCHER_NAME, () => new AccessLogBatcher(), {
  replayDeadLetter: () => replayDeadLetterAccessLog(),
})

export function pushAccessEvent(item: AccessLogItem): void {
  requireBatcher(accessLogBatcherToken).push(item)
}

export function flushAccessLog(): Promise<FlushResult> {
  const batcher = getBatcher(accessLogBatcherToken)
  if (!batcher) {
    return Promise.resolve({ committed: 0, deadLettered: 0 })
  }
  return batcher.flush()
}

export async function replayDeadLetterAccessLog(path?: string): Promise<{ replayed: number; failed: number }> {
  const batcher = requireBatcher(accessLogBatcherToken)
  return replayFromInfra(
    path ?? deadLetterPath(),
    deserializeFromDeadLetter,
    (items) => batcher.ingest(items),
    getLogger('analytics.batcher'),
  )
}
