import type { Env } from '@kobato/server/http/hono-env'

import { uiMessagesFor } from '@kobato/api/floor/i18n/catalog'
import { isPublicMessageKey } from '@kobato/api/floor/i18n/catalog-scope'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { PRE_INSTALL_TIME_ZONE, resolveAppLocalization } from '@kobato/server/floor/settings/app-localization'
import { englishTextFor } from '@kobato/server/infra/http/errors'
import { getBlogSettingsBundleSync, getBlogSettingsSnapshotSync } from '@kobato/server/infra/settings-holder'
import { resetBlogSettingsForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeRequestContext } from '@kobato/server/tests/utils/request-context'
import { makeSession } from '@kobato/server/tests/utils/session'
import { Hono } from 'hono'
import { beforeEach, describe, expect, it } from 'vitest'

const uiMessagesZhCN = uiMessagesFor('zh-CN')
const uiMessagesZhTW = uiMessagesFor('zh-TW')

const db = getTestDb()
const CSRF = 'cold-boot-csrf-token'

const { onErrorHandler } = await import('@kobato/server/http/errors')
const { createApiApp } = await import('@kobato/server/http/app')
const { buildInstallSectionRows, seedInstallSections } = await import('@kobato/server/domains/settings/service')

function seedInstalledSite(overrides: { locale: 'zh-TW'; timeZone: string; maxRequestBodySize?: number }): void {
  const built = buildInstallSectionRows({
    title: 'Test Blog',
    name: 'Admin',
    email: 'admin@example.com',
    hostname: 'localhost',
  })
  if (!built.ok) {
    throw new Error(`expected ok rows, got: ${englishTextFor(built.descriptor)}`)
  }
  const { maxRequestBodySize, ...generalOverrides } = overrides
  const rows = built.rows.map((row) => {
    if (row.scope === 'blog.general') {
      return { scope: row.scope, payload: Object.assign({}, row.payload, generalOverrides) }
    }
    if (row.scope === 'blog.limits' && maxRequestBodySize !== undefined) {
      return { scope: row.scope, payload: Object.assign({}, row.payload, { maxRequestBodySize }) }
    }
    return row
  })
  db.transaction(() => {
    seedInstallSections(db, rows, null)
  })
}

function makeApiApp() {
  const rc = makeRequestContext({ db, session: makeSession({ csrfToken: CSRF }) })
  const app = new Hono<Env>()
  app.use('*', async (c, next) => {
    c.set('requestContext', testFixture<Env['Variables']['requestContext']>(rc))
    await next()
  })
  app.route('/', createApiApp())
  app.onError(onErrorHandler)
  return { app, rc }
}

type BootstrapPayload = {
  i18n: { locale: string; messages: Record<string, string> }
  blogSettings: { siteIdentity?: { locale?: string } } | null
}

async function coldBootstrap(): Promise<BootstrapPayload> {
  const { app } = makeApiApp()
  const response = await app.request('/rpc/public/content/bootstrap', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-csrf-token': CSRF },
    body: '{}',
  })
  expect(response.status).toBe(200)
  const body = testFixture<{ json: BootstrapPayload }>(await response.json())
  return body.json
}

beforeEach(async () => {
  await clearAllTables(db)
  resetBlogSettingsForTests()
})

describe('cold /rpc/public/content/bootstrap', () => {
  it('hydrates settings before projecting localization (installed, non-default locale)', async () => {
    seedInstalledSite({ locale: 'zh-TW', timeZone: 'Asia/Taipei' })
    resetBlogSettingsForTests()
    expect(getBlogSettingsBundleSync()).toBeNull()

    const { app, rc } = makeApiApp()
    const response = await app.request('/rpc/public/content/bootstrap', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-csrf-token': CSRF },
      body: '{}',
    })

    expect(response.status).toBe(200)
    const json = testFixture<{
      json: { i18n: { locale: string; messages: Record<string, string> }; blogSettings: unknown }
    }>(await response.json())
    expect(json.json.i18n.locale).toBe('zh-TW')
    expect(Object.keys(json.json.i18n.messages).sort()).toEqual(
      Object.keys(uiMessagesZhTW)
        .filter((key) => isPublicMessageKey(key))
        .sort(),
    )
    expect(json.json.i18n.messages['common.action.reload']).toBe('重新整理')
    expect(getBlogSettingsBundleSync()).not.toBeNull()
    expect(rc.localization).toMatchObject({ locale: 'zh-TW', timeZone: 'Asia/Taipei', timeFormat: null })
    expect(rc.localization.revision).toBe(getBlogSettingsSnapshotSync().revision)
  })

  it('still defaults to zh-CN/UTC pre-install', async () => {
    resetBlogSettingsForTests()

    const { app, rc } = makeApiApp()
    const response = await app.request('/rpc/public/content/bootstrap', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-csrf-token': CSRF },
      body: '{}',
    })

    const json = testFixture<{ json: { i18n: { locale: string; messages: Record<string, string> } } }>(
      await response.json(),
    )
    expect(json.json.i18n.locale).toBe('zh-CN')
    expect(Object.keys(json.json.i18n.messages).sort()).toEqual(
      Object.keys(uiMessagesZhCN)
        .filter((key) => isPublicMessageKey(key))
        .sort(),
    )
    expect(rc.localization).toMatchObject({ locale: 'zh-CN', timeZone: PRE_INSTALL_TIME_ZONE, timeFormat: null })
    expect(resolveAppLocalization(getBlogSettingsSnapshotSync())).toMatchObject({
      locale: 'zh-CN',
      timeZone: PRE_INSTALL_TIME_ZONE,
      timeFormat: null,
    })
  })

  it('hydrates before the body-limit resolver (cold request uses the stored limit and locale)', async () => {
    seedInstalledSite({ locale: 'zh-TW', timeZone: 'Asia/Taipei', maxRequestBodySize: 1024 })
    resetBlogSettingsForTests()
    expect(getBlogSettingsBundleSync()).toBeNull()

    const { app } = makeApiApp()
    const body = 'x'.repeat(2048)
    const response = await app.request('/rpc/public/content/bootstrap', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': String(body.length),
        'x-csrf-token': CSRF,
      },
      body,
    })

    expect(response.status).toBe(413)
    const json = testFixture<{ error: { message: string } }>(await response.json())
    expect(json.error.message).toBe('請求內容過大')
  })

  it('hydrates before the CSRF guard (cold rejection still uses the site locale)', async () => {
    seedInstalledSite({ locale: 'zh-TW', timeZone: 'Asia/Taipei' })
    resetBlogSettingsForTests()
    expect(getBlogSettingsBundleSync()).toBeNull()

    const { app } = makeApiApp()
    const response = await app.request('/rpc/public/comments/edit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })

    expect(response.status).toBe(403)
    const json = testFixture<{ json: { code: string; message: string } }>(await response.json())
    expect(json.json.code).toBe('FORBIDDEN')
    expect(json.json.message).toBe('安全驗證失敗，請重新整理頁面後再試。')
    expect(getBlogSettingsBundleSync()).not.toBeNull()
  })

  it('answers the seeded locale through the full request path after a warm hydrate', async () => {
    seedInstalledSite({ locale: 'zh-TW', timeZone: 'Asia/Taipei' })

    const payload = await coldBootstrap()

    expect(payload.i18n.locale).toBe('zh-TW')
    expect(payload.blogSettings).toMatchObject({ siteIdentity: { locale: 'zh-TW' } })
  })
})
