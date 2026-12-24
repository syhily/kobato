import type { Env } from '@kobato/server/http/hono-env'

import { serializeKobatoRpcInput } from '@kobato/api/client/rpc-serialization'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { ensureCsrfToken } from '@kobato/server/domains/identity/csrf'
import { createApiApp } from '@kobato/server/http/app'
import { FONT_DIR } from '@kobato/server/infra/data-paths'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { stagedUploadPath } from '@kobato/server/infra/uploads/staged-uploads'
import { resetFontCache } from '@kobato/server/render/canvas-fonts'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { getTestDatabaseHandle } from '@kobato/server/tests/utils/integration-db'
import { makeRequestContext } from '@kobato/server/tests/utils/request-context'
import { adminSession } from '@kobato/server/tests/utils/session'
import {
  armStagedUploadsForTests,
  disarmStagedUploadsForTests,
  stagedFileExists,
  stageUploadForTests,
} from '@kobato/server/tests/utils/staged-uploads'
import { Hono } from 'hono'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'

const REAL_TTF = readFileSync(join(dirname(import.meta.filename), '../../../../fixtures/fonts/Barlow-Regular.ttf'))
const OG_FONT_PATH = join(FONT_DIR, 'og.ttf')
const ADMIN_VIEWER_ID = '1'

function createApp() {
  const session = adminSession()
  const app = new Hono<Env>()
  app.use('*', async (c, next) => {
    c.set('requestContext', makeRequestContext({ session }))
    await next()
  })
  return { app, csrf: { 'x-csrf-token': ensureCsrfToken(session) } }
}

let uploadsRoot: string

beforeEach(async () => {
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
  uploadsRoot = await armStagedUploadsForTests()
})

afterEach(async () => {
  await resetAllBatchers()
  await disarmStagedUploadsForTests(uploadsRoot)
})

afterAll(() => {
  rmSync(OG_FONT_PATH, { force: true })
})

async function stageCanvasFont(bytes: Uint8Array, fileName: string): Promise<string> {
  return stageUploadForTests({
    scope: 'admin',
    ownerKey: ADMIN_VIEWER_ID,
    payload: {
      kind: 'canvasFont',
      slot: 'og',
      file: { fileName, contentType: 'font/ttf', byteLength: bytes.length },
    },
    bytes,
  })
}

async function uploadCanvas(app: Hono<Env>, csrf: Record<string, string>, uploadId: string): Promise<Response> {
  return app.request('/rpc/admin/fonts/uploadCanvas', {
    method: 'POST',
    body: unsafeCast<BodyInit>(JSON.stringify(serializeKobatoRpcInput({ uploadId }))),
    headers: { 'content-type': 'application/json', ...csrf },
  })
}

describe('fontsRouter', () => {
  it('uploads a .ttf font for the og slot through the claim path', async () => {
    const { app, csrf } = createApp()
    app.route('/', createApiApp())
    const uploadId = await stageCanvasFont(REAL_TTF, 'font.ttf')

    const res = await uploadCanvas(app, csrf, uploadId)
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({ json: { slot: 'og', size: REAL_TTF.length } })
    expect(readFileSync(OG_FONT_PATH).equals(REAL_TTF)).toBe(true)
    expect(await stagedFileExists(stagedUploadPath(uploadId))).toBe(false)
  })

  it('invalidates the canvas font slot on upload — the next ensureCanvasFont re-reads', async () => {
    const { app, csrf } = createApp()
    app.route('/', createApiApp())
    writeFileSync(OG_FONT_PATH, REAL_TTF)
    const { ensureCanvasFont } = await import('@kobato/server/render/canvas-fonts')

    const first = await ensureCanvasFont('og')
    expect(first?.family).toBe('OPPO Sans')
    expect(first?.buffer.equals(REAL_TTF)).toBe(true)

    const cached = await ensureCanvasFont('og')
    expect(cached).toBe(first)

    const uploadId = await stageCanvasFont(REAL_TTF, 'font.ttf')
    const res = await uploadCanvas(app, csrf, uploadId)
    expect(res.status).toBe(200)

    const second = await ensureCanvasFont('og')
    expect(second).not.toBe(first)
    expect(second?.family).toBe('OPPO Sans')
    expect(second?.buffer.equals(REAL_TTF)).toBe(true)
  })

  it('answers 404 uploads.error.notFound for an unknown upload id', async () => {
    const { app, csrf } = createApp()
    app.route('/', createApiApp())

    const res = await uploadCanvas(app, csrf, '550e8400-e29b-41d4-a716-446655440000')
    expect(res.status).toBe(404)
    await expect(res.json()).resolves.toMatchObject({
      json: { data: { descriptor: { messageKey: 'uploads.error.notFound' } } },
    })
  })

  it('rejects a non-ttf/otf file by its claimed name and consumes the upload', async () => {
    const { app, csrf } = createApp()
    app.route('/', createApiApp())
    const uploadId = await stageCanvasFont(new Uint8Array([1, 2, 3]), 'font.woff2')

    const res = await uploadCanvas(app, csrf, uploadId)
    expect(res.status).toBe(400)
    expect(existsSync(OG_FONT_PATH)).toBe(false)
    expect(await stagedFileExists(stagedUploadPath(uploadId))).toBe(false)
  })

  it('rejects an empty file and consumes the upload', async () => {
    const { app, csrf } = createApp()
    app.route('/', createApiApp())
    const uploadId = await stageCanvasFont(new Uint8Array([]), 'font.ttf')

    const res = await uploadCanvas(app, csrf, uploadId)
    expect(res.status).toBe(400)
    expect(await stagedFileExists(stagedUploadPath(uploadId))).toBe(false)
  })
})
