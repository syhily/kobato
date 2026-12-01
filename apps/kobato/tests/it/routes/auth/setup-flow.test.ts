import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { sqliteOf } from '@kobato/db/sqlite/database'
import { setting } from '@kobato/db/sqlite/schema/config'
import { oneTimeToken } from '@kobato/db/sqlite/schema/one-time-token'
import { user } from '@kobato/db/sqlite/schema/user'
import { getDatabaseHandle } from '@kobato/server/bootstrap/db-lifecycle'
import { flushAuditLog } from '@kobato/server/domains/audit/services/batcher'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { emptySession } from '@kobato/server/tests/utils/session'
import { makeRouteContext } from '@tests/utils/context'
import { orpcStubCookies } from '@tests/utils/orpc-client-mock'
import { eq, sql } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@kobato/sdk/browser/client', async () => {
  const { createOrpcClientMockModule } = await import('@tests/utils/orpc-client-mock')
  return createOrpcClientMockModule()
})

const db = getTestDb()

const CSRF_TOKEN = 'setup-flow-csrf-token'

const route = await import('@/routes/auth/setup/index')

function routeContext(options: Record<string, unknown> = {}) {
  return makeRouteContext({ db, session: emptySession(), ...options })
}

async function loader(_args: Record<string, unknown> & { request: Request }): Promise<unknown> {
  return route.clientLoader()
}

async function action(args: Record<string, unknown> & { request: Request }): Promise<unknown> {
  return route.clientAction(unsafeCast<Parameters<typeof route.clientAction>[0]>({ request: args.request }))
}

beforeEach(async () => {
  initAllBatchers(getDatabaseHandle())
  await clearAllTables(db)
  const { __resetRateLimitsForTests } = await import('@kobato/server/infra/rate-limit')
  __resetRateLimitsForTests()
})

afterEach(async () => {
  await flushAuditLog()
  await resetAllBatchers()
})

async function readMintedSetupToken(): Promise<string> {
  const rows = await sqliteOf(db).select().from(oneTimeToken).where(eq(oneTimeToken.key, 'setup_token'))
  expect(rows).toHaveLength(1)
  return unsafeCast<string>(rows[0]!.payload)
}

describe('integration: /admin/setup full install flow', () => {
  it('verifies token then installs and redirects to /admin', async () => {
    const session = emptySession()
    session.set('csrfToken', CSRF_TOKEN)

    routeContext({ session })

    const loaderResult = await loader({
      request: new Request('http://localhost/admin/setup'),
    })

    const loaderPayload = unsafeCast<{ data: Record<string, unknown> }>(loaderResult).data
    expect(loaderPayload.setupTokenVerified).toBe(false)

    const setupToken = await readMintedSetupToken()
    const verifyFormData = new FormData()
    verifyFormData.set('intent', 'verify-token')
    verifyFormData.set('setup_token', setupToken)
    verifyFormData.set('csrf_token', CSRF_TOKEN)

    routeContext({ session })

    const verifyResult = await action({
      request: new Request('http://localhost/admin/setup', {
        method: 'POST',
        body: verifyFormData,
      }),
    })

    const verifyPayload = unsafeCast<{ data?: Record<string, unknown> }>(verifyResult).data
    expect(verifyPayload?.setupTokenVerified).toBe(true)

    const installFormData = new FormData()
    installFormData.set('intent', 'install')
    installFormData.set('title', 'My Blog')
    installFormData.set('name', 'Admin')
    installFormData.set('email', 'admin@example.com')
    installFormData.set('password', 'CorrectHorse1')
    installFormData.set('locale', 'en-US')
    installFormData.set('csrf_token', CSRF_TOKEN)

    routeContext({ session })

    let response: Response
    try {
      await action({
        request: new Request('http://localhost/admin/setup', {
          method: 'POST',
          body: installFormData,
        }),
      })
      throw new Error('expected the install action to throw its redirect')
    } catch (error) {
      if (!(error instanceof Response)) {
        throw error
      }
      response = error
    }

    expect(response.status).toBe(302)
    expect(response.headers.get('Location')).toBe('/admin')

    const adminRows = await sqliteOf(db).select().from(user).where(eq(user.role, 'admin'))
    expect(adminRows).toHaveLength(1)
    expect(adminRows[0]?.name).toBe('Admin')
    expect(adminRows[0]?.email).toBe('admin@example.com')
    expect(adminRows[0]?.role).toBe('admin')

    const settingRows = await sqliteOf(db)
      .select()
      .from(setting)
      .where(sql`${setting.scope} like 'blog.%'`)
    expect(settingRows.length).toBe(19)

    const scopes = new Set(settingRows.map((r) => r.scope))
    const EXPECTED_SECTIONS = [
      'blog.general',
      'blog.assets',
      'blog.navigation',
      'blog.socials',
      'blog.content',
      'blog.sidebar',
      'blog.comments',
      'blog.webmentions',
      'blog.seo',
      'blog.mail',
      'blog.newsletter',
      'blog.cache',
      'blog.rateLimit',
      'blog.fonts',
      'blog.backup',
      'blog.limits',
      'blog.analytics',
      'blog.security',
      'blog.observability',
    ]
    for (const scope of EXPECTED_SECTIONS) {
      expect(scopes.has(scope)).toBe(true)
    }

    const { getBlogSettingsBundleSync } = await import('@kobato/server/floor/settings/snapshot')
    expect(getBlogSettingsBundleSync()?.siteIdentity?.title).toBe('My Blog')
    expect(getBlogSettingsBundleSync()?.siteIdentity?.locale).toBe('en-US')

    expect(await sqliteOf(db).select().from(oneTimeToken).where(eq(oneTimeToken.key, 'setup_token'))).toHaveLength(0)

    expect(orpcStubCookies().some((c) => c.startsWith('__session='))).toBe(true)
  })

  it('install action without verification returns error', async () => {
    const session = emptySession()
    session.set('csrfToken', CSRF_TOKEN)

    const formData = new FormData()
    formData.set('intent', 'install')
    formData.set('title', 'My Blog')
    formData.set('name', 'Admin')
    formData.set('email', 'admin@example.com')
    formData.set('password', 'CorrectHorse1')
    formData.set('csrf_token', CSRF_TOKEN)

    routeContext({ session })

    const result = await action({
      request: new Request('http://localhost/admin/setup', {
        method: 'POST',
        body: formData,
      }),
    })

    const payload = unsafeCast<{ data?: { error?: string } }>(result).data
    expect(payload?.error).toBe('请先验证 Setup Token。')
  })
})
