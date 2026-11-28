// Adapted from hono/src/middleware/body-limit (MIT, https://github.com/honojs/hono):
// the buffered chunked path rebuilds the request from its URL — never from the
// request object, which fails undici's brand check on @hono/node-server's
// lightweight requests — preserves the inbound signal, and rejects a malformed
// content-length instead of passing it through.

import type { Env } from '@kobato/server/http/hono-env'
import type { Context, MiddlewareHandler } from 'hono'

import { HTTPException } from 'hono/http-exception'

type OnError = (c: Context<Env>) => Response | Promise<Response>

interface FixedBodyLimitOptions {
  maxSize: number
  onError?: OnError
}

const DEFAULT_ERROR_MESSAGE = 'Payload Too Large'

export function fixedBodyLimit(options: FixedBodyLimitOptions): MiddlewareHandler<Env> {
  const onError: OnError =
    options.onError ||
    (() => {
      const res = new Response(DEFAULT_ERROR_MESSAGE, { status: 413 })
      throw new HTTPException(413, { res })
    })

  return async function fixedBodyLimitMiddleware(c, next) {
    const raw = c.req.raw
    if (!raw.body) {
      return next()
    }

    if (raw.headers.has('content-length') && !raw.headers.has('transfer-encoding')) {
      const contentLength = parseInt(raw.headers.get('content-length') || '0', 10)
      return Number.isNaN(contentLength) || contentLength > options.maxSize ? onError(c) : next()
    }

    let size = 0
    let buffer = new Uint8Array(0)
    const rawReader = raw.body.getReader()
    for (;;) {
      const { done, value } = await rawReader.read()
      if (done) {
        break
      }
      const offset = size
      size += value.byteLength
      if (size > options.maxSize) {
        return onError(c)
      }
      if (size > buffer.length) {
        const grown = new Uint8Array(Math.min(options.maxSize, Math.max(size, buffer.length * 2)))
        grown.set(buffer.subarray(0, offset))
        buffer = grown
      }
      buffer.set(value, offset)
    }

    c.req.raw = new Request(raw.url, {
      method: raw.method,
      headers: raw.headers,
      body: buffer.subarray(0, size),
      signal: raw.signal,
    })
    return next()
  }
}
