import type { EnrichedAccessEvent } from '@kobato/db/duckdb/access-events'
import type { AnalyticsWriter } from '@kobato/db/duckdb/connection'
import type { DeviceEnvServerRow } from '@kobato/db/duckdb/device-env'

import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { appendAccessEvents } from '@kobato/db/duckdb/access-events'
import { appendDeviceEnvServerRows } from '@kobato/db/duckdb/device-env'
import { runInAnalyticsWriterTransaction } from '@kobato/db/duckdb/transaction'
import {
  BatchQueue,
  type FlushResult,
  replayDeadLetter,
  serializeDeadLetterJsonLines,
  writeDeadLetter,
} from '@kobato/server/infra/batch-queue'
import { ANALYTICS_DEAD_LETTER_PATH } from '@kobato/server/infra/data-paths'
import { registerTaskQueue, requireTaskQueue } from '@kobato/server/infra/task-queue-registry'
import { randomUUID } from 'node:crypto'
import z from 'zod'

const BATCHER_NAME = 'AccessLogBatcher'

export interface AccessLogItem {
  event: EnrichedAccessEvent
  envServer: DeviceEnvServerRow | null
}

/* oxlint-disable zod/prefer-string-schema-with-trim -- dead-letter rows preserve exact strings */
const requiredDateSchema = z.union([z.date(), z.string(), z.number()]).pipe(z.coerce.date())
const optionalEnvServerSchema = z
  .object({
    eventId: z.string(),
    timestamp: requiredDateSchema,
    uaFullVersion: z.string(),
    platform: z.string(),
    platformVersion: z.string().catch(''),
    model: z.string().catch(''),
    mobile: z.boolean().nullable().catch(null),
    brands: z.string().catch(''),
    arch: z.string().catch(''),
    bitness: z.string().catch(''),
    formFactors: z.string().catch(''),
    acceptLanguage: z.string().catch(''),
  })
  .nullish()
  .catch(() => null)
  .transform((row): DeviceEnvServerRow | null => row ?? null)

const accessLogItemSchema: z.ZodType<AccessLogItem> = z.preprocess(
  (value) =>
    isRecord(value) && !isRecord(value.event) ? { event: { ...value, eventId: '' }, envServer: null } : value,
  z.object({
    event: z.object({
      eventId: z
        .string()
        .min(1)
        .catch(() => randomUUID()),
      ts: requiredDateSchema,
      visitorHash: z.string(),
      path: z.string(),
      entityType: z.enum(['post', 'page']).nullable().catch(null),
      entityId: z.number().nullable().catch(null),
      referer: z.string().nullable().catch(null),
      refererHost: z.string().nullable().catch(null),
      country: z.string().nullable().catch(null),
      region: z.string().nullable().catch(null),
      city: z.string().nullable().catch(null),
      latitude: z.number().nullable().catch(null),
      longitude: z.number().nullable().catch(null),
      timezone: z.string().nullable().catch(null),
      language: z.string().nullable().catch(null),
      ua: z.string().nullable().catch(null),
      browser: z.string().nullable().catch(null),
      browserType: z.string().nullable().catch(null),
      os: z.string().nullable().catch(null),
      device: z.string().nullable().catch(null),
      deviceType: z.string().nullable().catch(null),
      isBot: z.boolean().catch(false),
    }),
    envServer: optionalEnvServerSchema,
  }),
)

function deadLetterPath(): string {
  return ANALYTICS_DEAD_LETTER_PATH
}

let getAccessLogWriter: (() => AnalyticsWriter) | null = null

export function wireAccessLogBatcher(deps: { getWriter: () => AnalyticsWriter }): void {
  getAccessLogWriter = deps.getWriter
}

function requireWriter(): AnalyticsWriter {
  if (getAccessLogWriter === null) {
    throw new Error('AccessLogBatcher used before wireAccessLogBatcher')
  }
  return getAccessLogWriter()
}

async function writeAccessLogItems(writer: AnalyticsWriter, items: AccessLogItem[]): Promise<void> {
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

async function writeAccessDeadLetter(items: AccessLogItem[]): Promise<FlushResult> {
  await writeDeadLetter(items, serializeDeadLetterJsonLines, deadLetterPath(), log)
  return { committed: 0, deadLettered: items.length }
}

import { getLogger } from '@kobato/server/infra/logger'
const log = getLogger('analytics.batcher')

export const accessLogQueueToken = registerTaskQueue(
  BATCHER_NAME,
  () =>
    new BatchQueue<AccessLogItem, AnalyticsWriter>(
      { flushIntervalMs: 1000, flushThreshold: 100 },
      'analytics.batcher',
      requireWriter,
      writeAccessLogItems,
      writeAccessDeadLetter,
    ),
  { replayDeadLetter: () => replayDeadLetterAccessLog() },
)

export function pushAccessEvent(item: AccessLogItem): void {
  requireTaskQueue(accessLogQueueToken).push(item)
}

export function drainAccessLog(): Promise<FlushResult> {
  return requireTaskQueue(accessLogQueueToken).drain()
}

export async function replayDeadLetterAccessLog(path?: string): Promise<{ replayed: number; failed: number }> {
  const queue = requireTaskQueue(accessLogQueueToken)
  return replayDeadLetter(path ?? deadLetterPath(), accessLogItemSchema, (items) => queue.ingest(items), log)
}
