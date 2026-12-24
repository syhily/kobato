import type { Env } from '@kobato/server/http/hono-env'
import type { MiddlewareHandler } from 'hono'

import { descriptorFor, DomainError } from '@kobato/server/infra/http/errors'

const DEFAULT_TIMEOUT_MS = 30_000

export function requestTimeout(timeoutMs = DEFAULT_TIMEOUT_MS): MiddlewareHandler<Env> {
  return async function requestTimeoutMiddleware(c, next) {
    if (c.req.path.startsWith('/rpc/')) {
      return next()
    }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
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
        throw new DomainError('SERVICE_UNAVAILABLE', descriptorFor('error.api.timeout'))
      }
      throw err
    } finally {
      clearTimeout(timer)
    }
    if (timedOut() && c.error !== undefined) {
      throw new DomainError('SERVICE_UNAVAILABLE', descriptorFor('error.api.timeout'))
    }
  }
}
