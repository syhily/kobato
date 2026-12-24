import type { DeviceEnvBeacon } from '@kobato/api/contracts/public/analytics'
import type { AnalyticsWriter } from '@kobato/db/duckdb/connection'
import type { DeviceEnvClientRow } from '@kobato/db/duckdb/device-env'

import { appendDeviceEnvClientRows, existingDeviceEnvEventIds } from '@kobato/db/duckdb/device-env'
import { ANALYTICS_ENV_DEAD_LETTER_PATH } from '@kobato/server/infra/data-paths'
import { getBatcher, registerBatcher, requireBatcher } from '@kobato/server/infra/db/batcher-registry'
import {
  type FlushResult,
  InsertBatcher,
  replayDeadLetter,
  serializeDeadLetterJsonLines,
  writeDeadLetter,
} from '@kobato/server/infra/db/insert-batcher'
import { getLogger } from '@kobato/server/infra/logger'
import { CallbackSlot, defineSharedInstance, sharedInstance } from '@kobato/server/infra/shared-instance'
import z from 'zod'

const BATCHER_NAME = 'DeviceEnvBeaconBatcher'

function deadLetterPath(): string {
  return ANALYTICS_ENV_DEAD_LETTER_PATH
}

export function toDeviceEnvClientRow(beacon: DeviceEnvBeacon, receivedAt: Date = new Date()): DeviceEnvClientRow {
  return {
    eventId: beacon.eventId,
    timestamp: receivedAt,
    screenW: beacon.screenW ?? null,
    screenH: beacon.screenH ?? null,
    availW: beacon.availW ?? null,
    availH: beacon.availH ?? null,
    viewportW: beacon.viewportW ?? null,
    viewportH: beacon.viewportH ?? null,
    dpr: beacon.dpr ?? null,
    colorDepth: beacon.colorDepth ?? null,
    touchPoints: beacon.touchPoints ?? null,
    pointer: beacon.pointer ?? '',
    hover: beacon.hover ?? '',
    colorScheme: beacon.colorScheme ?? '',
    reducedMotion: beacon.reducedMotion ?? null,
    netEffectiveType: beacon.netEffectiveType ?? '',
    netDownlink: beacon.netDownlink ?? null,
    netRtt: beacon.netRtt ?? null,
    netSaveData: beacon.netSaveData ?? null,
    locale: beacon.locale ?? '',
    timezone: beacon.timezone ?? '',
    hardwareConcurrency: beacon.hardwareConcurrency ?? null,
    deviceMemory: beacon.deviceMemory ?? null,
    hasStatic: beacon.hasStatic,
  }
}

/* oxlint-disable zod/prefer-string-schema-with-trim -- dead-letter rows preserve exact strings */
const deviceEnvClientRowSchema: z.ZodType<DeviceEnvClientRow> = z.object({
  eventId: z.string(),
  timestamp: z.union([z.date(), z.string(), z.number()]).pipe(z.coerce.date()),
  screenW: z.number().nullable().catch(null),
  screenH: z.number().nullable().catch(null),
  availW: z.number().nullable().catch(null),
  availH: z.number().nullable().catch(null),
  viewportW: z.number().nullable().catch(null),
  viewportH: z.number().nullable().catch(null),
  dpr: z.number().nullable().catch(null),
  colorDepth: z.number().nullable().catch(null),
  touchPoints: z.number().nullable().catch(null),
  pointer: z.string().catch(''),
  hover: z.string().catch(''),
  colorScheme: z.string().catch(''),
  reducedMotion: z.boolean().nullable().catch(null),
  netEffectiveType: z.string().catch(''),
  netDownlink: z.number().nullable().catch(null),
  netRtt: z.number().nullable().catch(null),
  netSaveData: z.boolean().nullable().catch(null),
  locale: z.string().catch(''),
  timezone: z.string().catch(''),
  hardwareConcurrency: z.number().nullable().catch(null),
  deviceMemory: z.number().nullable().catch(null),
  hasStatic: z.boolean().catch(false),
})

const envBeaconWriterKey = defineSharedInstance<CallbackSlot<() => AnalyticsWriter>>(
  'domains/analytics.device-env-beacon.writer',
)
const writerSlot = sharedInstance(envBeaconWriterKey, () => new CallbackSlot<() => AnalyticsWriter>())

export function wireDeviceEnvBeaconBatcher(deps: { getWriter: () => AnalyticsWriter }): void {
  writerSlot.set(deps.getWriter)
}

function requireWriter(): AnalyticsWriter {
  return writerSlot.require('DeviceEnvBeaconBatcher used before wireDeviceEnvBeaconBatcher')()
}

async function filterAlreadyStored(writer: AnalyticsWriter, rows: DeviceEnvClientRow[]): Promise<DeviceEnvClientRow[]> {
  if (rows.length === 0) {
    return rows
  }
  const stored = await existingDeviceEnvEventIds(writer, [...new Set(rows.map((row) => row.eventId))])

  const fresh: DeviceEnvClientRow[] = []
  const seen = new Set<string>()
  for (const row of rows) {
    if (stored.has(row.eventId) || seen.has(row.eventId)) {
      continue
    }
    seen.add(row.eventId)
    fresh.push(row)
  }
  return fresh
}

class DeviceEnvBeaconBatcher extends InsertBatcher<DeviceEnvClientRow, AnalyticsWriter> {
  constructor() {
    super({ flushIntervalMs: 1000, flushThreshold: 100 }, 'analytics.env-beacon', requireWriter)
  }

  protected async insertBatch(writer: AnalyticsWriter, rows: DeviceEnvClientRow[]): Promise<void> {
    const fresh = await filterAlreadyStored(writer, rows)
    if (fresh.length === 0) {
      return
    }
    await appendDeviceEnvClientRows(writer, fresh)
  }

  protected async onInsertFailed(rows: DeviceEnvClientRow[]): Promise<FlushResult> {
    await writeDeadLetter(rows, serializeDeadLetterJsonLines, deadLetterPath(), this.log)
    return { committed: 0, deadLettered: rows.length }
  }
}

export const deviceEnvBeaconBatcherToken = registerBatcher(BATCHER_NAME, () => new DeviceEnvBeaconBatcher(), {
  replayDeadLetter: () => replayDeadLetterDeviceEnv(),
})

export function pushDeviceEnvBeacon(beacon: DeviceEnvBeacon): void {
  requireBatcher(deviceEnvBeaconBatcherToken).push(toDeviceEnvClientRow(beacon))
}

export function flushDeviceEnvBeacons(): Promise<FlushResult> {
  const batcher = getBatcher(deviceEnvBeaconBatcherToken)
  if (!batcher) {
    return Promise.resolve({ committed: 0, deadLettered: 0 })
  }
  return batcher.flush()
}

export async function replayDeadLetterDeviceEnv(path?: string): Promise<{ replayed: number; failed: number }> {
  const batcher = requireBatcher(deviceEnvBeaconBatcherToken)
  return replayDeadLetter(
    path ?? deadLetterPath(),
    deviceEnvClientRowSchema,
    (rows) => batcher.ingest(rows),
    getLogger('analytics.env-beacon'),
  )
}
