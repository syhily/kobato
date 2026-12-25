import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { user as userTable } from '@kobato/db/sqlite/schema/user'
import { createApiApp } from '@kobato/server/http/app'
import { createKobatoApp } from '@kobato/server/http/kobato-app'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { createLoopbackFetch } from '@kobato/server/tests/utils/loopback'
import { getTestRuntime } from '@kobato/server/tests/utils/test-runtime'
import { beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

function makeBackend() {
  const app = createKobatoApp({
    mount: (hono) => hono.route('/', createApiApp()),
  })
  return createLoopbackFetch(app)
}

beforeEach(async () => {
  getTestRuntime()
  await clearAllTables(db)
  await db.insert(userTable).values({ name: 'Admin', email: 'app-test@local.test', role: 'admin', password: 'hashed' })
  setBlogSettingsBundleForTests({
    ...TEST_BLOG_SETTINGS_BUNDLE,
    limits: { ...TEST_BLOG_SETTINGS_BUNDLE.limits!, maxRequestBodySize: 64 * 1024 },
  })
})

describe('createApiApp with real router and middleware pipeline', () => {
  it('returns 404 for unmatched RPC requests', async () => {
    const res = await makeBackend()('http://127.0.0.1/rpc/unknown-procedure', { method: 'POST' })
    expect(res.status).toBe(404)
  })

  it('rejects oversized requests with the configured 413 body before invoking the RPC handler', async () => {
    const res = await makeBackend()('http://127.0.0.1/rpc/public/content/bootstrap', {
      method: 'POST',
      body: 'x'.repeat(256 * 1024),
      headers: { 'content-type': 'application/json', 'content-length': String(256 * 1024) },
    })
    expect(res.status).toBe(413)
  })
})
