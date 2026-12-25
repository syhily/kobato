import {
  geoipRuntime,
  setGeoipDbPathOverride as applyGeoipPathOverride,
} from '@kobato/server/domains/analytics/geoip/runtime'
import { MAXMIND_DB_PATH, MAXMIND_META_PATH } from '@kobato/server/infra/data-paths'
import path from 'node:path'

const pathState = geoipRuntime()

export function geoipDbPath(): string {
  return pathState.override ?? MAXMIND_DB_PATH
}

export function geoipMetaPath(): string {
  const dbPath = geoipDbPath()
  if (pathState.override === null) {
    return MAXMIND_META_PATH
  }
  return path.join(path.dirname(dbPath), 'GeoLite2-City.meta.json')
}

export function setGeoipDbPathOverride(dbPath: string | null): boolean {
  return applyGeoipPathOverride(dbPath)
}
