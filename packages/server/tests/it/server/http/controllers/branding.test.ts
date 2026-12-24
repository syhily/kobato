import type { Env } from '@kobato/server/http/hono-env'

import { serializeKobatoRpcInput } from '@kobato/api/client/rpc-serialization'
import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { upsertSetting } from '@kobato/db/sqlite/operations/system/setting'
import { ensureCsrfToken } from '@kobato/server/domains/identity/csrf'
import { createApiApp } from '@kobato/server/http/app'
import { __resetStorageBackendsForTests, __setStorageBackendForTests } from '@kobato/server/infra/storage/registry'
import { stagedUploadPath } from '@kobato/server/infra/uploads/staged-uploads'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeMemoryBackend } from '@kobato/server/tests/utils/memory-storage'
import { makeRequestContext } from '@kobato/server/tests/utils/request-context'
import { adminSession } from '@kobato/server/tests/utils/session'
import {
  armStagedUploadsForTests,
  disarmStagedUploadsForTests,
  stagedFileExists,
  stageUploadForTests,
} from '@kobato/server/tests/utils/staged-uploads'
import { Hono } from 'hono'
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const mem = makeMemoryBackend()
const db = getTestDb()

const SVG_BYTES = '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>'
const ASSETS_SCOPE = SECTION_REGISTRY.assets.scope
const ADMIN_VIEWER_ID = '1'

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

let uploadsRoot: string

beforeEach(async () => {
  __setStorageBackendForTests('s3', mem.backend)
  await clearAllTables(db)
  seedAssetsRow()
  uploadsRoot = await armStagedUploadsForTests()
})

afterEach(async () => {
  __resetStorageBackendsForTests()
  mem.reset()
  await disarmStagedUploadsForTests(uploadsRoot)
})

async function stageBrandingUpload(slot: string): Promise<string> {
  return stageUploadForTests({
    scope: 'admin',
    ownerKey: ADMIN_VIEWER_ID,
    payload: {
      kind: 'branding',
      slot,
      file: { fileName: 'logo.svg', contentType: 'image/svg+xml', byteLength: SVG_BYTES.length },
    },
    bytes: Buffer.from(SVG_BYTES, 'utf8'),
  })
}

async function uploadBranding(
  app: Hono<Env>,
  csrf: Record<string, string>,
  input: Record<string, unknown>,
  headers: Record<string, string> = {},
): Promise<Response> {
  return app.request('/rpc/admin/branding/upload', {
    method: 'POST',
    body: unsafeCast<BodyInit>(JSON.stringify(serializeKobatoRpcInput(input))),
    headers: { 'content-type': 'application/json', ...csrf, ...headers },
  })
}

describe('brandingRouter', () => {
  it('uploads a valid branding asset from the staged upload', async () => {
    const { app, csrf } = createApp()
    const uploadId = await stageBrandingUpload('logoSvg')

    const res = await uploadBranding(app, csrf, { uploadId })
    expect(res.status).toBe(200)
    const body = unsafeCast<{ json: { slot: string; ref: { etag: string } } }>(await res.json())
    expect(body.json.slot).toBe('logoSvg')
    expect(body.json.ref.etag).toBe(createHash('sha256').update(SVG_BYTES, 'utf8').digest('hex'))
    expect(mem.store.size).toBe(1)
    expect([...mem.store.values()][0]!.body.toString('utf8')).toBe(SVG_BYTES)
    expect(await stagedFileExists(stagedUploadPath(uploadId))).toBe(false)
  })

  it('rejects upload with unknown slot and keeps the staged upload', async () => {
    const { app, csrf } = createApp()
    const uploadId = await stageBrandingUpload('nope')

    const res = await uploadBranding(app, csrf, { uploadId })
    expect(res.status).toBe(400)
    expect(await stagedFileExists(stagedUploadPath(uploadId))).toBe(true)
  })

  it('rejects upload when the uploadId is missing', async () => {
    const { app, csrf } = createApp()

    const res = await uploadBranding(app, csrf, {})
    expect(res.status).toBe(400)
  })

  it('rejects uploads that exceed the body limit', async () => {
    const { app, csrf } = createApp()
    const uploadId = await stageBrandingUpload('logoSvg')

    const res = await uploadBranding(app, csrf, { uploadId }, { 'Content-Length': String(3 * 1024 * 1024) })
    expect(res.status).toBe(413)
    await expect(res.json()).resolves.toMatchObject({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: '请求体过大',
        descriptor: { messageKey: 'error.api.payloadTooLarge' },
      },
    })
  })
})
