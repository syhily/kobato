import type { ReaderModel } from '@maxmind/geoip2-node'

import { runtimeSingleton } from '@kobato/server/infra/dev-host-state'

export interface GeoipRuntimeState {
  override: string | null
  readerPromise: Promise<ReaderModel | null> | undefined
}

function isGeoipRuntimeState(value: unknown): value is GeoipRuntimeState {
  return typeof value === 'object' && value !== null && 'override' in value && 'readerPromise' in value
}

const state = runtimeSingleton<GeoipRuntimeState>(
  'domains.geoip.runtime',
  (): GeoipRuntimeState => ({ override: null, readerPromise: undefined }),
  isGeoipRuntimeState,
)

export function geoipRuntime(): GeoipRuntimeState {
  return state
}

export function setGeoipDbPathOverride(dbPath: string | null): boolean {
  if (state.override === dbPath) {
    return false
  }
  state.override = dbPath
  state.readerPromise = undefined
  return true
}

export function resetGeoipReader(): void {
  state.readerPromise = undefined
}
