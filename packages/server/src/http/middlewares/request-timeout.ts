import type { Env } from '@kobato/server/http/hono-env'
import type { MiddlewareHandler } from 'hono'

import { localizedHttpException } from '@kobato/server/http/localized-http-exception'

const DEFAULT_TIMEOUT_MS = 30_000

export interface TimeoutOverride {
  readonly prefix: string
  readonly timeoutMs: number
}

export function requestTimeout(
  timeoutMs = DEFAULT_TIMEOUT_MS,
  overrides: readonly TimeoutOverride[] = [],
): MiddlewareHandler<Env> {
  return async function requestTimeoutMiddleware(c, next) {
    const override = overrides.find((entry) => c.req.path.startsWith(entry.prefix))
    const effectiveTimeoutMs = override?.timeoutMs ?? timeoutMs
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), effectiveTimeoutMs)
    timer.unref()

    const raw = c.req.raw
    const clientSignal = raw.signal
    const combined = AbortSignal.any([clientSignal, controller.signal])

    const init: RequestInit & { duplex?: 'half' } = {
      method: raw.method,
      headers: raw.headers,
      signal: combined,
    }
    if (raw.body !== null) {
      init.body = raw.body
      init.duplex = 'half'
    }
    c.req.raw = new Request(raw.url, init)

    const timedOut = () => controller.signal.aborted && !clientSignal.aborted
    try {
      await next()
    } catch (err) {
      if (timedOut()) {
        throw localizedHttpException(503, 'error.api.timeout')
      }
      throw err
    } finally {
      clearTimeout(timer)
    }
    if (timedOut() && c.error !== undefined) {
      throw localizedHttpException(503, 'error.api.timeout')
    }
  }
}
