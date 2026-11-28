// Adapted from hono/src/middleware/body-limit (MIT, https://github.com/honojs/hono):
// the chunked path streams a pass-through body with a running byte count instead
// of buffering, resolves the cap per request, rebuilds the request from its URL —
// never from the request object, which fails undici's brand check on
// @hono/node-server's lightweight requests — and preserves the inbound signal.

import type { Env } from '@kobato/server/http/hono-env'
import type { Context, MiddlewareHandler } from 'hono'

import { localizedHttpException } from '@kobato/server/http/localized-http-exception'
import { HTTPException } from 'hono/http-exception'

type OnError = (c: Context<Env>) => Response | Promise<Response>

interface DynamicBodyLimitOptions {
  maxSize: number | (() => number)
  onError?: OnError
}

const DEFAULT_ERROR_MESSAGE = 'Payload Too Large'

export function dynamicBodyLimit(options: DynamicBodyLimitOptions): MiddlewareHandler<Env> {
  const onError: OnError =
    options.onError ||
    (() => {
      const res = new Response(DEFAULT_ERROR_MESSAGE, { status: 413 })
      throw new HTTPException(413, { res })
    })

  function resolveMaxSize(): number {
    return typeof options.maxSize === 'function' ? options.maxSize() : options.maxSize
  }

  return async function dynamicBodyLimitMiddleware(c, next) {
    if (!c.req.raw.body) {
      return next()
    }

    const maxSize = resolveMaxSize()

    const hasTransferEncoding = c.req.raw.headers.has('transfer-encoding')
    const hasContentLength = c.req.raw.headers.has('content-length')

    if (hasContentLength && !hasTransferEncoding) {
      const contentLength = parseInt(c.req.raw.headers.get('content-length') || '0', 10)
      if (Number.isNaN(contentLength) || contentLength > maxSize) {
        return onError(c)
      }
      return next()
    }

    let size = 0
    const rawReader = c.req.raw.body.getReader()

    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        const { done, value } = await rawReader.read()
        if (done) {
          controller.close()
          return
        }
        size += value.byteLength
        if (size > maxSize) {
          void rawReader.cancel().catch(() => undefined)
          controller.error(localizedHttpException(413, 'error.api.payloadTooLarge'))
          return
        }
        controller.enqueue(value)
      },
      cancel(reason) {
        void rawReader.cancel(reason)
      },
    })

    const init: RequestInit & { duplex: 'half' } = {
      method: c.req.raw.method,
      headers: c.req.raw.headers,
      body,
      signal: c.req.raw.signal,
      duplex: 'half',
    }
    c.req.raw = new Request(c.req.raw.url, init)

    return next()
  }
}
