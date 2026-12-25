import type { City, ReaderModel } from '@maxmind/geoip2-node'

import { geoipDbPath } from '@kobato/server/domains/analytics/geoip/paths'
import { geoipRuntime, resetGeoipReader, setGeoipDbPathOverride } from '@kobato/server/domains/analytics/geoip/runtime'
import { serverConfig } from '@kobato/server/infra/config'
import { isPathInside } from '@kobato/server/infra/data-paths'
import { getLogger } from '@kobato/server/infra/logger'
import { Reader } from '@maxmind/geoip2-node'
import { existsSync } from 'node:fs'

const log = getLogger('analytics.geoip')

const readerCache = geoipRuntime()

export function setMaxmindDbPathOverride(path: string | null): void {
  setGeoipDbPathOverride(path)
}

function activeDbPath(): string {
  return geoipDbPath()
}

async function openReader(): Promise<ReaderModel | null> {
  const dbPath = activeDbPath()
  const dataPath = serverConfig.storage.data
  if (!isPathInside(dbPath, dataPath)) {
    log.warn('MaxMind DB path is outside data directory; geo enrichment disabled', {
      path: dbPath,
      dataPath,
    })
    return null
  }
  if (!existsSync(dbPath)) {
    log.debug('MaxMind DB not found; geo enrichment disabled', { path: dbPath })
    return null
  }
  const reader = await Reader.open(dbPath)
  log.info('MaxMind GeoLite2 reader opened', { path: dbPath })
  return reader
}

function memoizedReader(): Promise<ReaderModel | null> | undefined {
  return readerCache.readerPromise
}

export function getGeoReader(): Promise<ReaderModel | null> {
  const memoized = memoizedReader()
  if (memoized !== undefined) {
    return memoized
  }
  const pending = openReader().catch((err: unknown) => {
    if (readerCache.readerPromise === pending) {
      readerCache.readerPromise = undefined
    }
    log.warn('MaxMind reader failed to open; will retry on next lookup', {
      err: err instanceof Error ? err.message : String(err),
    })
    return null
  })
  readerCache.readerPromise = pending
  return pending
}

export function resetGeoReader(): void {
  resetGeoipReader()
}

export async function lookupCity(ip: string): Promise<City | null> {
  if (!ip) {
    return null
  }
  const reader = await getGeoReader()
  if (!reader) {
    return null
  }
  try {
    return reader.city(ip)
  } catch {
    return null
  }
}
