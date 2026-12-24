import { TUS_APPEND_TIMEOUT_MS, TUS_BASE_PATHS } from '@kobato/api/contracts/primitives'

export const DEFAULT_REQUEST_TIMEOUT_MS = 30_000

export const REQUEST_TIMEOUT_PATH_PREFIXES_MS: ReadonlyArray<readonly [string, number]> = [
  ['/rpc/admin/backup/uploadRestore', 30 * 60_000],
  ['/rpc/admin/backup/uploadRestoreDecrypt', 30 * 60_000],
  ['/rpc/admin/backup/create', 30 * 60_000],
  ['/rpc/admin/backup/restore', 30 * 60_000],
  ['/rpc/admin/branding/upload', 30 * 60_000],
  ['/rpc/admin/fonts/upload', 30 * 60_000],
  ['/rpc/admin/fonts/uploadCanvas', 30 * 60_000],
  ['/rpc/admin/geoip/upload', 30 * 60_000],
  ['/rpc/account/setup/restore', 30 * 60_000],
]

const REQUEST_TIMEOUT_OVERRIDES = [
  ...REQUEST_TIMEOUT_PATH_PREFIXES_MS.map(([prefix, timeoutMs]) => ({ prefix, timeoutMs })),
  ...Object.values(TUS_BASE_PATHS).map((prefix) => ({ prefix, timeoutMs: TUS_APPEND_TIMEOUT_MS })),
]

export function requestTimeoutMsForUrl(urlPath: string, defaultMs: number): number {
  let timeoutMs = defaultMs
  for (const override of REQUEST_TIMEOUT_OVERRIDES) {
    const matches = urlPath === override.prefix || urlPath.startsWith(`${override.prefix}/`)
    if (matches && override.timeoutMs > timeoutMs) {
      timeoutMs = override.timeoutMs
    }
  }
  return timeoutMs
}

export function requestTimeoutMsForProcedure(path: readonly string[], defaultMs: number): number {
  return requestTimeoutMsForUrl(`/rpc/${path.join('/')}`, defaultMs)
}

export interface BoundedUpstreamSignal {
  readonly signal: AbortSignal
  readonly timedOut: boolean
  release: () => void
}

export function boundedUpstreamSignal(outer: AbortSignal, timeoutMs: number): BoundedUpstreamSignal {
  const controller = new AbortController()
  const timeout = AbortSignal.timeout(timeoutMs)
  let timedOut = false
  const abortFromTimeout = () => {
    timedOut = true
    controller.abort(timeout.reason)
  }
  const abortFromOuter = () => {
    controller.abort(outer.reason)
  }
  timeout.addEventListener('abort', abortFromTimeout)
  if (outer.aborted) {
    abortFromOuter()
  } else {
    outer.addEventListener('abort', abortFromOuter)
  }
  return {
    signal: controller.signal,
    get timedOut() {
      return timedOut
    },
    release: () => {
      timeout.removeEventListener('abort', abortFromTimeout)
    },
  }
}
