import type { ServerType } from '@hono/node-server'

import { createKobatoApp, listenKobato } from '@kobato/server/http/kobato-app'
import { getTestRuntime } from '@kobato/server/tests/utils/test-runtime'
import { afterEach, describe, expect, it } from 'vitest'

const openServers: ServerType[] = []

afterEach(async () => {
  await Promise.all(openServers.splice(0).map((srv) => new Promise<void>((resolve) => srv.close(() => resolve()))))
})

describe('createKobatoApp with the real middleware pipeline', () => {
  it('invokes the mount hook on the configured Hono app and serves mounted routes', async () => {
    const app = createKobatoApp({
      mount: (target) => {
        target.get('/mounted-probe', (c) => c.json({ ok: true }))
      },
    })
    const res = await app.request('/mounted-probe')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })

  it('answers 404 for unmounted paths through the configured middleware stack', async () => {
    const app = createKobatoApp()
    const res = await app.request('/admin/signin')
    expect(res.status).toBe(404)
  })
})

describe('listenKobato on a real ephemeral port', () => {
  it('binds the app fetch handler on the given port and serves requests without touching global objects', async () => {
    const app = createKobatoApp({
      mount: (target) => {
        target.get('/healthz-local', (c) => c.text('listening'))
      },
    })
    let boundPort = 0
    const server = listenKobato(app, { port: 0 })
    openServers.push(server)
    await new Promise<void>((resolve) => {
      const timer = setInterval(() => {
        const addr = server.address()
        if (addr && typeof addr === 'object') {
          boundPort = addr.port
          clearInterval(timer)
          resolve()
        }
      }, 5)
    })
    expect(boundPort).toBeGreaterThan(0)
    const res = await fetch(`http://127.0.0.1:${boundPort}/healthz-local`)
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('listening')
  })
})

getTestRuntime()
