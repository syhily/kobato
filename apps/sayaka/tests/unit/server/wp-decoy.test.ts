import { isWordPressDecoyPath, NOT_WORDPRESS_STATUS_TEXT } from '@kobato/api/floor/utils/wp-decoy'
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

describe('isWordPressDecoyPath', () => {
  it('flags WordPress and php probes', () => {
    for (const path of ['/wp-content/plugins/x.php', '/wp-includes/js/jquery.js', '/cgi-bin/luci', '/xmlrpc.php']) {
      expect(isWordPressDecoyPath(path), path).toBe(true)
    }
  })

  it('never decoys the legit admin paths or normal pages', () => {
    for (const path of ['/', '/admin', '/admin/signin', '/admin/setup', '/posts/hello', '/feed']) {
      expect(isWordPressDecoyPath(path), path).toBe(false)
    }
  })
})

describe('perimeter.wpDecoy (shared sdk middleware)', () => {
  it('answers 404 Not WordPress for decoy paths', async () => {
    const app = new Hono()
    app.use(perimeter.wpDecoy)
    app.get('/xmlrpc.php', (c) => c.text('unreachable'))
    const response = await app.request('/xmlrpc.php')
    expect(response.status).toBe(404)
    expect(await response.text()).toBe(NOT_WORDPRESS_STATUS_TEXT)
  })
})
