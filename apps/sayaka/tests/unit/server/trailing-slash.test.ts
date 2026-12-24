import { createKobatoHono } from '@kobato/sdk/server/create-kobato-hono'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'

// @vitest-environment node

const perimeter = createKobatoHono({
  kobatoOrigin: 'http://127.0.0.1:8787',
  kobatoRpcUrl: 'http://127.0.0.1:8787/rpc',
  requestTimeoutMs: 1000,
  trustedProxies: [],
  getLogger: () => ({ error: () => undefined }),
})

function makeApp() {
  const app = new Hono()
  app.use(perimeter.trailingSlashNormaliser({ skipPrefixes: ['/rpc/'] }))
  app.get('/page/:num', (c) => c.text('page'))
  app.post('/rpc/public/content/home', (c) => c.text('rpc'))
  return app
}

describe('sayaka trailingSlashNormaliser (shared sdk middleware)', () => {
  it('redirects GET with trailing slashes to the normalised path, preserving the query', async () => {
    const response = await makeApp().request('/page/2/?a=1')
    expect(response.status).toBe(301)
    expect(response.headers.get('location')).toBe('/page/2?a=1')
  })

  it('leaves the root path alone', async () => {
    const response = await makeApp().request('/')
    expect(response.status).toBe(404)
  })

  it('never redirects the /rpc/ prefix because POST is non-safe and GET /rpc/ is a path prefix', async () => {
    const app = makeApp()
    const response = await app.request('/rpc/public/content/home', { method: 'POST' })
    expect(response.status).toBe(200)
  })
})
