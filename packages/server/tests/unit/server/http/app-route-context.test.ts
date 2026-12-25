import type { Env } from '@kobato/server/http/hono-env'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'

type TestEnv = {
  Variables: {
    requestContext: Env['Variables']['requestContext'] & { marker?: string }
  }
}

function buildApp(mount: string) {
  const app = new Hono<TestEnv>()
  app.use('*', async (c, next) => {
    c.set('requestContext', testFixture<TestEnv['Variables']['requestContext']>({ marker: 'derived-once' }))
    await next()
  })
  const sub = new Hono<TestEnv>()
  sub.use(async (c) => c.text(c.var.requestContext?.marker ?? 'DROPPED'))
  app.route(mount, sub)
  return app
}

describe('app.route c.var contract', () => {
  it('keeps c.var visible inside a root-mounted sub-app (production basename)', async () => {
    const res = await buildApp('').request('/posts/anything')
    expect(await res.text()).toBe('derived-once')
  })

  it('keeps c.var visible inside a path-mounted sub-app', async () => {
    const res = await buildApp('/blog').request('/blog/posts')
    expect(await res.text()).toBe('derived-once')
  })
})
