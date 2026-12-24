import type { DeviceEnvBeacon } from '@kobato/api/contracts/public/analytics'
import type { AnalyticsWriter } from '@kobato/db/duckdb/connection'
import type { DeviceEnvClientRow } from '@kobato/db/duckdb/device-env'

import { appendDeviceEnvClientRows, existingDeviceEnvEventIds } from '@kobato/db/duckdb/device-env'
import { ANALYTICS_ENV_DEAD_LETTER_PATH } from '@kobato/server/infra/data-paths'
import { getBatcher, registerBatcher, requireBatcher } from '@kobato/server/infra/db/batcher-registry'
import {
  booleanOrFalse,
  booleanOrNull,
  dateOrUndefined,
  numberOrNull,
  stringOrEmpty,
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

function reviveClientRow(raw: Record<string, unknown>): DeviceEnvClientRow | null {
  const timestamp = dateOrUndefined(raw.timestamp)
  if (typeof raw.eventId !== 'string' || timestamp === undefined) {
    return null
  }
  return {
    eventId: raw.eventId,
    timestamp,
    screenW: numberOrNull(raw.screenW),
    screenH: numberOrNull(raw.screenH),
    availW: numberOrNull(raw.availW),
    availH: numberOrNull(raw.availH),
    viewportW: numberOrNull(raw.viewportW),
    viewportH: numberOrNull(raw.viewportH),
    dpr: numberOrNull(raw.dpr),
    colorDepth: numberOrNull(raw.colorDepth),
    touchPoints: numberOrNull(raw.touchPoints),
    pointer: stringOrEmpty(raw.pointer),
    hover: stringOrEmpty(raw.hover),
    colorScheme: stringOrEmpty(raw.colorScheme),
    reducedMotion: booleanOrNull(raw.reducedMotion),
    netEffectiveType: stringOrEmpty(raw.netEffectiveType),
    netDownlink: numberOrNull(raw.netDownlink),
    netRtt: numberOrNull(raw.netRtt),
    netSaveData: booleanOrNull(raw.netSaveData),
    locale: stringOrEmpty(raw.locale),
    timezone: stringOrEmpty(raw.timezone),
    hardwareConcurrency: numberOrNull(raw.hardwareConcurrency),
    deviceMemory: numberOrNull(raw.deviceMemory),
    hasStatic: booleanOrFalse(raw.hasStatic),
  }
}

function deserializeFromDeadLetter(line: string): DeviceEnvClientRow | null {
  return deserializeDeadLetterJsonLine(line, reviveClientRow)
}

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
  return replayFromInfra(
    path ?? deadLetterPath(),
    deserializeFromDeadLetter,
    (rows) => batcher.ingest(rows),
    getLogger('analytics.env-beacon'),
  )
}
