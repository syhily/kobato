import type { Env } from '@kobato/server/http/hono-env'
import type { MiddlewareHandler } from 'hono'

import { BACKUP_FILE_MAX_BYTES } from '@kobato/api/contracts/account/setup'
import { TUS_BASE_PATHS, TUS_VERSION } from '@kobato/api/contracts/primitives'

const TUS_CAPABILITY_HEADERS: Readonly<Record<string, string>> = {
  'Tus-Version': TUS_VERSION,
  'Tus-Extension': 'termination,expiration',
  'Tus-Max-Size': String(BACKUP_FILE_MAX_BYTES),
}

export function matchesTusBase(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`)
}

export function isTusPath(pathname: string): boolean {
  return Object.values(TUS_BASE_PATHS).some((base) => matchesTusBase(pathname, base))
}

export function applyTusResponseHeaders(headers: Headers, method: string, status: number): void {
  if (method === 'OPTIONS') {
    if (status < 200 || status >= 300) {
      return
    }
    for (const [key, value] of Object.entries(TUS_CAPABILITY_HEADERS)) {
      if (!headers.has(key)) {
        headers.set(key, value)
      }
    }
    return
  }
  if (!headers.has('Tus-Resumable')) {
    headers.set('Tus-Resumable', TUS_VERSION)
  }
}

export function withTusResponseHeaders(response: Response, method: string): Response {
  try {
    applyTusResponseHeaders(response.headers, method, response.status)
    return response
  } catch {
    const headers = new Headers(response.headers)
    applyTusResponseHeaders(headers, method, response.status)
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
  }
}

export function tusResponseMiddleware(): MiddlewareHandler<Env> {
  return async (c, next) => {
    await next()
    if (isTusPath(c.req.path)) {
      c.res = withTusResponseHeaders(c.res, c.req.method)
    }
  }
}
