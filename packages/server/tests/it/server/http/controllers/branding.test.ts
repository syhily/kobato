import type { Env } from '@kobato/server/http/hono-env'

import { serializeKobatoRpcInput } from '@kobato/api/client/rpc-serialization'
import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { upsertSetting } from '@kobato/db/sqlite/operations/system/setting'
import { ensureCsrfToken } from '@kobato/server/domains/auth/csrf'
import { createApiApp } from '@kobato/server/http/app'
import { __resetStorageBackendsForTests, __setStorageBackendForTests } from '@kobato/server/infra/storage/registry'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeMemoryBackend } from '@kobato/server/tests/utils/memory-storage'
import { makeRequestContext } from '@kobato/server/tests/utils/request-context'
import { adminSession } from '@kobato/server/tests/utils/session'
import { Hono } from 'hono'
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const mem = makeMemoryBackend()
const db = getTestDb()

const SVG_BYTES = '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>'
const ASSETS_SCOPE = SECTION_REGISTRY.assets.scope

function seedAssetsRow(branding?: Record<string, unknown>): void {
  const base = {
    asset: { host: 'cdn.example.com', scheme: 'https' },
    storage: {
      enabled: true,
      endpoint: 'https://s3.example.com',
      region: 'auto',
      bucket: 'b',
      accessKeyId: 'k',
      secretAccessKey: 's',
      forcePathStyle: false,
      urlTemplate: '',
    },
    upload: { maxBytes: 8 * 1024 * 1024, jpegQuality: 82 },
  }
  upsertSetting(db, branding === undefined ? base : { ...base, branding }, null, ASSETS_SCOPE)
}

function createApp() {
  const session = adminSession()
  const app = new Hono<Env>()
  app.use('*', async (c, next) => {
    c.set('requestContext', makeRequestContext({ session, db }))
    await next()
  })
  app.route('/', createApiApp())
  return { app, csrf: { 'x-csrf-token': ensureCsrfToken(session) } }
}

beforeEach(async () => {
  __setStorageBackendForTests('s3', mem.backend)
  await clearAllTables(db)
  seedAssetsRow()
})

afterEach(async () => {
  __resetStorageBackendsForTests()
  mem.reset()
})

describe('brandingRouter', () => {
  it('uploads a valid branding asset', async () => {
    const { app, csrf } = createApp()

    const uploadBody = unsafeCast<BodyInit>(
      serializeKobatoRpcInput({
        slot: 'logoSvg',
        file: new File([SVG_BYTES], 'logo.svg', { type: 'image/svg+xml' }),
      }),
    )

    const res = await app.request('/rpc/admin/branding/upload', { method: 'POST', body: uploadBody, headers: csrf })
    expect(res.status).toBe(200)
    const body = unsafeCast<{ json: { slot: string; ref: { etag: string } } }>(await res.json())
    expect(body.json.slot).toBe('logoSvg')
    expect(body.json.ref.etag).toBe(createHash('sha256').update(SVG_BYTES, 'utf8').digest('hex'))
    expect(mem.store.size).toBe(1)
    expect([...mem.store.values()][0]!.body.toString('utf8')).toBe(SVG_BYTES)
  })

  it('rejects upload with unknown slot', async () => {
    const { app, csrf } = createApp()

    const form = new FormData()
    form.append('slot', 'nope')
    form.append('file', new File([SVG_BYTES], 'logo.svg', { type: 'image/svg+xml' }))

    const res = await app.request('/rpc/admin/branding/upload', { method: 'POST', body: form, headers: csrf })
    expect(res.status).toBe(400)
  })

  it('rejects upload when file is missing', async () => {
    const { app, csrf } = createApp()

    const form = new FormData()
    form.append('slot', 'logoSvg')

    const res = await app.request('/rpc/admin/branding/upload', { method: 'POST', body: form, headers: csrf })
    expect(res.status).toBe(400)
  })

  it('rejects uploads that exceed the body limit', async () => {
    const { app, csrf } = createApp()

    const form = new FormData()
    form.append('slot', 'logoSvg')
    form.append('file', new File(['x'], 'logo.svg', { type: 'image/svg+xml' }))

    const res = await app.request('/rpc/admin/branding/upload', {
      method: 'POST',
      body: form,
      headers: { ...csrf, 'Content-Length': String(3 * 1024 * 1024) },
    })
    expect(res.status).toBe(413)
    await expect(res.json()).resolves.toMatchObject({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: '上传文件过大',
        descriptor: { messageKey: 'common.error.uploadTooLarge' },
      },
    })
  })
})
