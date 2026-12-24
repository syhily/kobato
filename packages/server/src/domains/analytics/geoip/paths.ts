import path from 'node:path'

import { MAXMIND_DB_PATH, MAXMIND_META_PATH } from '../../../infra/data-paths'
import { sharedInstance } from '../../../infra/shared-instance'

const pathState = sharedInstance<{ override: string | null }>('domains/analytics/geoip.path-state', () => ({
  override: null,
}))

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

export function setGeoipDbPathOverrideForTests(dbPath: string | null): boolean {
  const changed = pathState.override !== dbPath
  pathState.override = dbPath
  return changed
}
