import type { DeviceEnvBeacon } from '@kobato/api/contracts/public/analytics'
import type { AnalyticsWriter } from '@kobato/db/duckdb/connection'
import type { DeviceEnvClientRow } from '@kobato/db/duckdb/device-env'

import { appendDeviceEnvClientRows, existingDeviceEnvEventIds } from '@kobato/db/duckdb/device-env'

import { ANALYTICS_ENV_DEAD_LETTER_PATH } from '../../../infra/data-paths'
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

function nullableNumber(value: unknown): number | null {
  return typeof value === 'number' ? value : null
}

function reviveClientRow(raw: Record<string, unknown>): DeviceEnvClientRow | null {
  if (typeof raw.eventId !== 'string' || (typeof raw.timestamp !== 'number' && typeof raw.timestamp !== 'string')) {
    return null
  }
  const timestamp = new Date(raw.timestamp)
  if (Number.isNaN(timestamp.getTime())) {
    return null
  }
  return {
    eventId: raw.eventId,
    timestamp,
    screenW: nullableNumber(raw.screenW),
    screenH: nullableNumber(raw.screenH),
    availW: nullableNumber(raw.availW),
    availH: nullableNumber(raw.availH),
    viewportW: nullableNumber(raw.viewportW),
    viewportH: nullableNumber(raw.viewportH),
    dpr: nullableNumber(raw.dpr),
    colorDepth: nullableNumber(raw.colorDepth),
    touchPoints: nullableNumber(raw.touchPoints),
    pointer: typeof raw.pointer === 'string' ? raw.pointer : '',
    hover: typeof raw.hover === 'string' ? raw.hover : '',
    colorScheme: typeof raw.colorScheme === 'string' ? raw.colorScheme : '',
    reducedMotion: typeof raw.reducedMotion === 'boolean' ? raw.reducedMotion : null,
    netEffectiveType: typeof raw.netEffectiveType === 'string' ? raw.netEffectiveType : '',
    netDownlink: nullableNumber(raw.netDownlink),
    netRtt: nullableNumber(raw.netRtt),
    netSaveData: typeof raw.netSaveData === 'boolean' ? raw.netSaveData : null,
    locale: typeof raw.locale === 'string' ? raw.locale : '',
    timezone: typeof raw.timezone === 'string' ? raw.timezone : '',
    hardwareConcurrency: nullableNumber(raw.hardwareConcurrency),
    deviceMemory: nullableNumber(raw.deviceMemory),
    hasStatic: raw.hasStatic === true,
  }
}

function deserializeFromDeadLetter(line: string): DeviceEnvClientRow | null {
  return deserializeDeadLetterJsonLine(line, reviveClientRow)
}

const writerSlot = sharedInstance(
  'domains/analytics.device-env-beacon.writer',
  () => new CallbackSlot<() => AnalyticsWriter>(),
)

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

registerBatcher(BATCHER_NAME, () => new DeviceEnvBeaconBatcher(), {
  replayDeadLetter: () => replayDeadLetterDeviceEnv(),
})

export function pushDeviceEnvBeacon(beacon: DeviceEnvBeacon): void {
  requireBatcher<DeviceEnvBeaconBatcher>(BATCHER_NAME).push(toDeviceEnvClientRow(beacon))
}

export function flushDeviceEnvBeacons(): Promise<FlushResult> {
  const batcher = getBatcher<DeviceEnvBeaconBatcher>(BATCHER_NAME)
  if (!batcher) {
    return Promise.resolve({ committed: 0, deadLettered: 0 })
  }
  return batcher.flush()
}

export async function replayDeadLetterDeviceEnv(path?: string): Promise<{ replayed: number; failed: number }> {
  const batcher = requireBatcher<DeviceEnvBeaconBatcher>(BATCHER_NAME)
  return replayFromInfra(
    path ?? deadLetterPath(),
    deserializeFromDeadLetter,
    (rows) => batcher.ingest(rows),
    getLogger('analytics.env-beacon'),
  )
}
