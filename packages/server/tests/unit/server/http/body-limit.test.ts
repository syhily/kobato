import type { Env } from '@kobato/server/http/hono-env'
import type { Context } from 'hono'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { errorJsonResponse, onErrorHandler } from '@kobato/server/http/errors'
import { dynamicBodyLimit } from '@kobato/server/http/middlewares/dynamic-body-limit'
import { Hono } from 'hono'
import { describe, expect, it, vi } from 'vitest'
import z from 'zod'

const bodyLimitErrorSchema = z.object({ error: z.object({ code: z.string().trim(), message: z.string().trim() }) })

describe('dynamicBodyLimit', () => {
  function makeApp(maxSize: number | (() => number), onError?: (c: Context<Env>) => Response) {
    const app = new Hono<Env>()
    app.onError(onErrorHandler)
    app.use(
      dynamicBodyLimit({
        maxSize,
        onError: onError ?? ((c) => errorJsonResponse(c, 413, 'error.api.payloadTooLarge')),
      }),
    )
    app.post('/test', async (c) => {
      await c.req.text()
      return c.json({ ok: true })
    })
    app.get('/test', (c) => c.json({ ok: true }))
    return app
  }

  it('allows GET requests without body', async () => {
    const app = makeApp(100)
    const res = await app.request('/test', { method: 'GET' })
    expect(res.status).toBe(200)
    const body = testFixture<{ ok: boolean }>(await res.json())
    expect(body.ok).toBe(true)
  })

  it('allows POST with content-length within limit', async () => {
    const app = makeApp(100)
    const res = await app.request('/test', {
      method: 'POST',
      body: 'x'.repeat(50),
      headers: { 'content-length': '50' },
    })
    expect(res.status).toBe(200)
    const body = testFixture<{ ok: boolean }>(await res.json())
    expect(body.ok).toBe(true)
  })

  it('rejects POST with content-length exceeding limit', async () => {
    const app = makeApp(100)
    const res = await app.request('/test', {
      method: 'POST',
      body: 'x'.repeat(200),
      headers: { 'content-length': '200' },
    })
    expect(res.status).toBe(413)
    const body = bodyLimitErrorSchema.parse(await res.json())
    expect(body.error.code).toBe('PAYLOAD_TOO_LARGE')
  })

  it('allows stream body within limit', async () => {
    const app = makeApp(100)
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('x'.repeat(50)))
        controller.close()
      },
    })
    const res = await app.request('/test', {
      method: 'POST',
      body: stream,
      // @ts-expect-error — Node.js fetch requires duplex when sending a stream body
      duplex: 'half',
    })
    expect(res.status).toBe(200)
    const body = testFixture<{ ok: boolean }>(await res.json())
    expect(body.ok).toBe(true)
  })

  it('rejects stream body exceeding limit', async () => {
    const app = makeApp(100)
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('x'.repeat(200)))
        controller.close()
      },
    })
    const res = await app.request('/test', {
      method: 'POST',
      body: stream,
      // @ts-expect-error — Node.js fetch requires duplex when sending a stream body
      duplex: 'half',
    })
    expect(res.status).toBe(413)
  })

  it('cancels the upstream reader when a stream body exceeds the limit', async () => {
    const app = makeApp(100)
    const cancel = vi.fn()
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('x'.repeat(200)))
      },
      cancel,
    })
    const res = await app.request('/test', {
      method: 'POST',
      body: stream,
      // @ts-expect-error — Node.js fetch requires duplex when sending a stream body
      duplex: 'half',
    })
    expect(res.status).toBe(413)
    expect(cancel).toHaveBeenCalled()
  })

  it('uses dynamic maxSize on each request', async () => {
    let maxSize = 50
    const app = makeApp(() => maxSize)

    const res1 = await app.request('/test', {
      method: 'POST',
      body: 'x'.repeat(100),
      headers: { 'content-length': '100' },
    })
    expect(res1.status).toBe(413)

    maxSize = 200
    const res2 = await app.request('/test', {
      method: 'POST',
      body: 'x'.repeat(100),
      headers: { 'content-length': '100' },
    })
    expect(res2.status).toBe(200)
    const body = testFixture<{ ok: boolean }>(await res2.json())
    expect(body.ok).toBe(true)
  })

  it('uses custom onError handler', async () => {
    const app = makeApp(10, (c) => c.text('custom error', 413))
    const res = await app.request('/test', {
      method: 'POST',
      body: 'x'.repeat(100),
      headers: { 'content-length': '100' },
    })
    expect(res.status).toBe(413)
    expect(await res.text()).toBe('custom error')
  })
})
