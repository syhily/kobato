import type { Env } from '@kobato/server/http/hono-env'

import { serializeKobatoRpcInput } from '@kobato/api/client/rpc-serialization'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { ensureCsrfToken } from '@kobato/server/domains/auth/csrf'
import { createApiApp } from '@kobato/server/http/app'
import { FONT_DIR } from '@kobato/server/infra/data-paths'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { resetFontCache } from '@kobato/server/render/canvas-fonts'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { getTestDatabaseHandle } from '@kobato/server/tests/utils/integration-db'
import { makeRequestContext } from '@kobato/server/tests/utils/request-context'
import { adminSession } from '@kobato/server/tests/utils/session'
import { Hono } from 'hono'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'

const REAL_TTF = readFileSync(join(dirname(import.meta.filename), '../../../../fixtures/fonts/Barlow-Regular.ttf'))
const OG_FONT_PATH = join(FONT_DIR, 'og.ttf')

function createApp() {
  const session = adminSession()
  const app = new Hono<Env>()
  app.use('*', async (c, next) => {
    c.set('requestContext', makeRequestContext({ session }))
    await next()
  })
  return { app, csrf: { 'x-csrf-token': ensureCsrfToken(session) } }
}

beforeEach(() => {
  resetFontCache()
  mkdirSync(FONT_DIR, { recursive: true })
  rmSync(OG_FONT_PATH, { force: true })
  setBlogSettingsBundleForTests(
    unsafeCast<typeof TEST_BLOG_SETTINGS_BUNDLE>({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      fonts: { ...TEST_BLOG_SETTINGS_BUNDLE.fonts, og: { family: 'OPPO Sans' } },
    }),
  )
  initAllBatchers(getTestDatabaseHandle())
})

afterEach(async () => {
  await resetAllBatchers()
})

afterAll(() => {
  rmSync(OG_FONT_PATH, { force: true })
})

async function makeRouter() {
  return createApiApp()
}

describe('fontsRouter', () => {
  it('uploads a .ttf font for the og slot', async () => {
    const { app, csrf } = createApp()
    app.route('/', await makeRouter())

    const body = unsafeCast<BodyInit>(
      serializeKobatoRpcInput({ slot: 'og', file: new File([REAL_TTF], 'font.ttf', { type: 'font/ttf' }) }),
    )
    const res = await app.request('/rpc/admin/fonts/uploadCanvas', { method: 'POST', body, headers: csrf })
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({ json: { slot: 'og', size: REAL_TTF.length } })
    expect(readFileSync(OG_FONT_PATH).equals(REAL_TTF)).toBe(true)
  })

  it('invalidates the canvas font slot on upload — the next ensureCanvasFont re-reads', async () => {
    const { app, csrf } = createApp()
    app.route('/', await makeRouter())
    writeFileSync(OG_FONT_PATH, REAL_TTF)
    const { ensureCanvasFont } = await import('@kobato/server/render/canvas-fonts')

    const first = await ensureCanvasFont('og')
    expect(first?.family).toBe('OPPO Sans')
    expect(first?.buffer.equals(REAL_TTF)).toBe(true)

    const cached = await ensureCanvasFont('og')
    expect(cached).toBe(first)

    const body = unsafeCast<BodyInit>(
      serializeKobatoRpcInput({ slot: 'og', file: new File([REAL_TTF], 'font.ttf', { type: 'font/ttf' }) }),
    )
    const res = await app.request('/rpc/admin/fonts/uploadCanvas', { method: 'POST', body, headers: csrf })
    expect(res.status).toBe(200)

    const second = await ensureCanvasFont('og')
    expect(second).not.toBe(first)
    expect(second?.family).toBe('OPPO Sans')
    expect(second?.buffer.equals(REAL_TTF)).toBe(true)
  })

  it('rejects an unknown slot', async () => {
    const { app, csrf } = createApp()
    app.route('/', await makeRouter())

    const form = new FormData()
    form.append('slot', 'body')
    form.append('file', new File(['fontdata'], 'font.ttf', { type: 'font/ttf' }))

    const res = await app.request('/rpc/admin/fonts/uploadCanvas', { method: 'POST', body: form, headers: csrf })
    expect(res.status).toBe(400)
  })

  it('rejects a non-ttf/otf file', async () => {
    const { app, csrf } = createApp()
    app.route('/', await makeRouter())

    const form = new FormData()
    form.append('slot', 'og')
    form.append('file', new File(['fontdata'], 'font.woff2', { type: 'font/woff2' }))

    const res = await app.request('/rpc/admin/fonts/uploadCanvas', { method: 'POST', body: form, headers: csrf })
    expect(res.status).toBe(400)
  })

  it('rejects an empty file', async () => {
    const { app, csrf } = createApp()
    app.route('/', await makeRouter())

    const form = new FormData()
    form.append('slot', 'og')
    form.append('file', new File([], 'font.ttf', { type: 'font/ttf' }))

    const res = await app.request('/rpc/admin/fonts/uploadCanvas', { method: 'POST', body: form, headers: csrf })
    expect(res.status).toBe(400)
  })
})
