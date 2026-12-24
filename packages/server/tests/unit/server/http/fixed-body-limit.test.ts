import type { Context } from 'hono'

import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'

import type { Env } from '../../../../src/http/hono-env'

import { fixedBodyLimit } from '../../../../src/http/middlewares/fixed-body-limit'

describe('fixedBodyLimit', () => {
  function makeApp(maxSize: number, onError?: (c: Context<Env>) => Response) {
    const app = new Hono<Env>()
    app.use(fixedBodyLimit({ maxSize, onError }))
    app.post('/test', async (c) => {
      const text = await c.req.text()
      return c.json({ ok: true, length: text.length })
    })
    app.get('/test', (c) => c.json({ ok: true }))
    return app
  }

  function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
    return new ReadableStream({
      start(controller) {
        for (const chunk of chunks) {
          controller.enqueue(new TextEncoder().encode(chunk))
        }
        controller.close()
      },
    })
  }

  it('allows requests without a body', async () => {
    const res = await makeApp(100).request('/test', { method: 'GET' })
    expect(res.status).toBe(200)
  })

  it('allows a content-length body within the limit', async () => {
    const res = await makeApp(100).request('/test', {
      method: 'POST',
      body: 'x'.repeat(50),
      headers: { 'content-length': '50' },
    })
    expect(res.status).toBe(200)
  })

  it('rejects a content-length body over the limit through onError', async () => {
    const app = makeApp(100, (c) => c.text('overflow', 413))
    const res = await app.request('/test', {
      method: 'POST',
      body: 'x'.repeat(200),
      headers: { 'content-length': '200' },
    })
    expect(res.status).toBe(413)
    expect(await res.text()).toBe('overflow')
  })

  it('answers the default 413 when no onError is given', async () => {
    const res = await makeApp(100).request('/test', {
      method: 'POST',
      body: 'x'.repeat(200),
      headers: { 'content-length': '200' },
    })
    expect(res.status).toBe(413)
    expect(await res.text()).toBe('Payload Too Large')
  })

  it('buffers a chunked body under the limit and hands the full bytes downstream', async () => {
    const res = await makeApp(100).request('/test', {
      method: 'POST',
      body: streamOf(['a'.repeat(40), 'b'.repeat(40)]),
      // @ts-expect-error — Node.js fetch requires duplex when sending a stream body
      duplex: 'half',
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, length: 80 })
  })

  it('rejects a chunked body over the limit through onError', async () => {
    const app = makeApp(100, (c) => c.text('overflow', 413))
    const res = await app.request('/test', {
      method: 'POST',
      body: streamOf(['x'.repeat(60), 'y'.repeat(60)]),
      // @ts-expect-error — Node.js fetch requires duplex when sending a stream body
      duplex: 'half',
    })
    expect(res.status).toBe(413)
    expect(await res.text()).toBe('overflow')
  })

  it('preserves the inbound request signal across the buffered rebuild', async () => {
    const controller = new AbortController()
    let captured: AbortSignal | undefined
    const app = new Hono<Env>()
    app.use(fixedBodyLimit({ maxSize: 100 }))
    app.post('/test', async (c) => {
      await c.req.text()
      captured = c.req.raw.signal
      return c.json({ ok: true })
    })
    const res = await app.request('/test', {
      method: 'POST',
      body: streamOf(['x'.repeat(10)]),
      // @ts-expect-error — Node.js fetch requires duplex when sending a stream body
      duplex: 'half',
      signal: controller.signal,
    })
    expect(res.status).toBe(200)
    expect(captured?.aborted).toBe(false)
    controller.abort()
    expect(captured?.aborted).toBe(true)
  })
})
