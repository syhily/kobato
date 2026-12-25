import { MAXMIND_DB_PATH, MAXMIND_META_PATH } from '@kobato/server/infra/data-paths'
import { globalSlot } from '@kobato/server/infra/global-slot'
import path from 'node:path'

const pathState = globalSlot(
  Symbol.for('kobato.server.geoip.path-state'),
  (): { override: string | null } => ({ override: null }),
  (value): value is { override: string | null } => value !== null && typeof value === 'object' && 'override' in value,
)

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
  const changed = pathState.override !== dbPath
  pathState.override = dbPath
  return changed
}
