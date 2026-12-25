import type { Env } from '@kobato/server/http/hono-env'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { requestTimeout } from '@kobato/server/http/middlewares/request-timeout'
import { Hono, type Context } from 'hono'
import { describe, expect, it } from 'vitest'

describe('requestTimeout', () => {
  it('allows fast requests through', async () => {
    const app = new Hono<Env>()
    app.use(requestTimeout(1000))
    app.get('/fast', (c) => c.json({ ok: true }))

    const res = await app.request('/fast')
    expect(res.status).toBe(200)
    const body = testFixture<{ ok: boolean }>(await res.json())
    expect(body.ok).toBe(true)
  })

  it('injects a combined signal into c.req.raw without Proxy', async () => {
    const app = new Hono<Env>()
    app.use(requestTimeout(1000))

    let capturedSignal: AbortSignal | undefined
    app.get('/capture', (c) => {
      capturedSignal = c.req.raw.signal
      return c.json({ ok: true })
    })

    const res = await app.request('/capture')
    expect(res.status).toBe(200)
    expect(capturedSignal).toBeDefined()
    expect(capturedSignal!.aborted).toBe(false)
  })

  it('cancels the combined signal when timeout fires', async () => {
    const app = new Hono<Env>()
    app.use(requestTimeout(50))

    let signalAborted = false
    app.get('/check', async (c) => {
      const signal = c.req.raw.signal
      await new Promise<void>((resolve) => {
        const onAbort = () => {
          signalAborted = true
          resolve()
        }
        signal.addEventListener('abort', onAbort, { once: true })
        setTimeout(resolve, 5_000)
      })
      return c.json({ aborted: signalAborted })
    })

    const res = await app.request('/check')
    expect(res.status).toBe(200)
    expect(signalAborted).toBe(true)
  })

  it('leaves /rpc/* to the oRPC deadline and still owns every other path', async () => {
    const app = new Hono<Env>()
    app.use(requestTimeout(20))

    const capture = async (c: Context<Env>) => {
      const signal = c.req.raw.signal
      const aborted = await new Promise<boolean>((resolve) => {
        signal.addEventListener('abort', () => resolve(true), { once: true })
        setTimeout(() => resolve(false), 300)
      })
      return c.json({ aborted })
    }
    app.get('/rpc/admin/backup/restore', capture)
    app.post('/rpc/public/likes/increase', capture)
    app.get('/health', capture)

    const readAborted = async (path: string, init?: RequestInit): Promise<boolean> => {
      const res = await app.request(path, init)
      return testFixture<{ aborted: boolean }>(await res.json()).aborted
    }

    expect(await readAborted('/rpc/admin/backup/restore')).toBe(false)
    expect(await readAborted('/rpc/public/likes/increase', { method: 'POST' })).toBe(false)
    expect(await readAborted('/health')).toBe(true)
  })
})
