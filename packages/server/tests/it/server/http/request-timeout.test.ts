import type { ServerType } from '@hono/node-server'

import { serve } from '@hono/node-server'
import { postChunked } from '@kobato/test/post-chunked'
import { Hono } from 'hono'
import { requestId } from 'hono/request-id'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { Env } from '../../../../src/http/hono-env'

import { onErrorHandler } from '../../../../src/http/errors'
import { dynamicBodyLimit } from '../../../../src/http/middlewares/dynamic-body-limit'
import { fixedBodyLimit } from '../../../../src/http/middlewares/fixed-body-limit'
import { requestTimeout } from '../../../../src/http/middlewares/request-timeout'

const DEADLINE_MS = 200

let server: ServerType
let baseUrl: string
let slowSignalAborted = false

beforeAll(async () => {
  const app = new Hono<Env>()
  app.onError(onErrorHandler)
  app.use(requestId())
  app.use(requestTimeout(DEADLINE_MS))
  app.get('/slow', async (c) => {
    const signal = c.req.raw.signal
    await new Promise<void>((resolve, reject) => {
      const pending = setTimeout(resolve, 10_000)
      signal.addEventListener(
        'abort',
        () => {
          slowSignalAborted = true
          clearTimeout(pending)
          reject(new Error('downstream work aborted'))
        },
        { once: true },
      )
    })
    return c.json({ ok: true })
  })
  app.get('/fast', (c) => c.json({ ok: true }))
  app.post(
    '/guarded-slow',
    fixedBodyLimit({ maxSize: 1_000_000 }),
    dynamicBodyLimit({ maxSize: 1_000_000 }),
    async (c) => {
      const signal = c.req.raw.signal
      const aborted = await new Promise<boolean>((resolve, reject) => {
        const fallback = setTimeout(() => resolve(false), 2_000)
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(fallback)
            reject(new Error('downstream work aborted'))
          },
          { once: true },
        )
      })
      return c.json({ aborted })
    },
  )
  const port = await new Promise<number>((resolve) => {
    server = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1', overrideGlobalObjects: false }, (info) =>
      resolve(info.port),
    )
  })
  baseUrl = `http://127.0.0.1:${port}`
})

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
})

describe('requestTimeout over a real @hono/node-server', () => {
  it('answers 503 error.api.timeout when the downstream unwinds past the deadline', async () => {
    const started = Date.now()
    const res = await fetch(`${baseUrl}/slow`)
    const elapsed = Date.now() - started
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ error: { descriptor: { messageKey: 'error.api.timeout' } } })
    expect(slowSignalAborted).toBe(true)
    expect(elapsed).toBeLessThan(10_000)
  })

  it('leaves a route within the deadline untouched', async () => {
    const res = await fetch(`${baseUrl}/fast`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })

  it('propagates the deadline through the body-limit request rebuilds to the handler signal', async () => {
    const res = await postChunked(baseUrl, '/guarded-slow', JSON.stringify({ json: { ping: 'x'.repeat(64) } }))
    expect(res.status).toBe(503)
    expect(JSON.parse(res.body)).toMatchObject({ error: { descriptor: { messageKey: 'error.api.timeout' } } })
  })
})
