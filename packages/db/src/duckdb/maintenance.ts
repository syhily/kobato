import { stat } from 'node:fs/promises'

import type { AnalyticsHandle } from './connection'
import type { DuckDBLogger } from './logger'

import { ACCESS_EVENTS_RETENTION_DAYS } from './access-events'
import { engineOf } from './connection'
import { checkpointAnalyticsDatabase } from './database'
import { ANALYTICS_TABLES } from './schema'

async function analyticsFileSize(handle: AnalyticsHandle): Promise<number | null> {
  if (handle.inMemory) {
    return null
  }
  const stats = await stat(handle.path).catch(() => null)
  return stats?.size ?? null
}

async function countRetentionRows(handle: AnalyticsHandle): Promise<bigint> {
  const { reader } = engineOf(handle)
  let total = 0n
  for (const table of ANALYTICS_TABLES) {
    const result = await reader.runAndReadAll(`SELECT count(*) AS c FROM ${table}`)
    const rawCount: unknown = result.getRowObjects()[0]?.c
    total +=
      typeof rawCount === 'bigint' || typeof rawCount === 'number' || typeof rawCount === 'string'
        ? BigInt(rawCount)
        : 0n
  }
  return total
}

export async function runAccessLogRetention(handle: AnalyticsHandle, logger?: DuckDBLogger): Promise<void> {
  try {
    const beforeCount = await countRetentionRows(handle)
    const beforeSize = await analyticsFileSize(handle)

    const cutoffSec = Math.floor((Date.now() - ACCESS_EVENTS_RETENTION_DAYS * 24 * 60 * 60 * 1000) / 1000)
    for (const table of ANALYTICS_TABLES) {
      await engineOf(handle).writer.runAndReadAll(`DELETE FROM ${table} WHERE timestamp < to_timestamp(?)`, [cutoffSec])
    }
    await checkpointAnalyticsDatabase(handle)

    const afterCount = await countRetentionRows(handle)
    const afterSize = await analyticsFileSize(handle)
    logger?.info('analytics maintenance completed', {
      retentionDays: ACCESS_EVENTS_RETENTION_DAYS,
      rowsBefore: beforeCount,
      rowsAfter: afterCount,
      bytesBefore: beforeSize,
      bytesAfter: afterSize,
    })
  } catch (error) {
    logger?.error('analytics maintenance failed', { error: error instanceof Error ? error.message : String(error) })
  }
}
