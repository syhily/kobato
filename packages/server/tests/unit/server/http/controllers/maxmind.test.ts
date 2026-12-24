import type { Env } from '@kobato/server/http/hono-env'

import { serializeKobatoRpcInput } from '@kobato/api/client/rpc-serialization'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { ensureCsrfToken } from '@kobato/server/domains/identity/csrf'
import { createApiApp } from '@kobato/server/http/app'
import { MAXMIND_DB_PATH, MAXMIND_META_PATH } from '@kobato/server/infra/data-paths'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { stagedUploadPath } from '@kobato/server/infra/uploads/staged-uploads'
import { getTestDatabaseHandle } from '@kobato/server/tests/utils/integration-db'
import { minimalMmdbBytes } from '@kobato/server/tests/utils/minimal-mmdb'
import { makeRequestContext } from '@kobato/server/tests/utils/request-context'
import { adminSession } from '@kobato/server/tests/utils/session'
import {
  armStagedUploadsForTests,
  disarmStagedUploadsForTests,
  stagedFileExists,
  stageUploadForTests,
} from '@kobato/server/tests/utils/staged-uploads'
import { Hono } from 'hono'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'

const MMDB = minimalMmdbBytes()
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
  mkdirSync(dirname(MAXMIND_DB_PATH), { recursive: true })
  rmSync(MAXMIND_DB_PATH, { force: true })
  rmSync(`${MAXMIND_DB_PATH}.upload`, { force: true })
  rmSync(MAXMIND_META_PATH, { force: true })
  initAllBatchers(getTestDatabaseHandle())
  uploadsRoot = await armStagedUploadsForTests()
})

afterEach(async () => {
  await resetAllBatchers()
  await disarmStagedUploadsForTests(uploadsRoot)
})

afterAll(() => {
  rmSync(MAXMIND_DB_PATH, { force: true })
  rmSync(`${MAXMIND_DB_PATH}.upload`, { force: true })
  rmSync(MAXMIND_META_PATH, { force: true })
})

async function stageMaxmind(bytes: Uint8Array, fileName: string): Promise<string> {
  return stageUploadForTests({
    scope: 'admin',
    ownerKey: ADMIN_VIEWER_ID,
    payload: {
      kind: 'maxmind',
      file: { fileName, contentType: 'application/octet-stream', byteLength: bytes.length },
    },
    bytes,
  })
}

async function uploadGeoip(app: Hono<Env>, csrf: Record<string, string>, uploadId: string): Promise<Response> {
  return app.request('/rpc/admin/geoip/upload', {
    method: 'POST',
    body: unsafeCast<BodyInit>(JSON.stringify(serializeKobatoRpcInput({ uploadId }))),
    headers: { 'content-type': 'application/json', ...csrf },
  })
}

describe('maxmindRouter', () => {
  it('uploads and validates a real .mmdb file through the maxmind reader', async () => {
    const { app, csrf } = createApp()
    app.route('/', createApiApp())
    const uploadId = await stageMaxmind(new Uint8Array(MMDB), 'GeoLite2-City.mmdb')

    const res = await uploadGeoip(app, csrf, uploadId)
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({ json: { size: MMDB.length } })
    expect(readFileSync(MAXMIND_DB_PATH).equals(MMDB)).toBe(true)
    expect(existsSync(`${MAXMIND_DB_PATH}.upload`)).toBe(false)
    expect(readFileSync(MAXMIND_META_PATH, 'utf8')).toContain('"source":"upload"')
    expect(await stagedFileExists(stagedUploadPath(uploadId))).toBe(false)
  })

  it('rejects non-mmdb files', async () => {
    const { app, csrf } = createApp()
    app.route('/', createApiApp())
    const uploadId = await stageMaxmind(new Uint8Array([1, 2, 3]), 'notes.txt')

    const res = await uploadGeoip(app, csrf, uploadId)
    expect(res.status).toBe(400)
    expect(existsSync(MAXMIND_DB_PATH)).toBe(false)
    expect(await stagedFileExists(stagedUploadPath(uploadId))).toBe(false)
  })

  it('rejects an empty file', async () => {
    const { app, csrf } = createApp()
    app.route('/', createApiApp())
    const uploadId = await stageMaxmind(new Uint8Array([]), 'GeoLite2-City.mmdb')

    const res = await uploadGeoip(app, csrf, uploadId)
    expect(res.status).toBe(400)
    expect(existsSync(MAXMIND_DB_PATH)).toBe(false)
    expect(await stagedFileExists(stagedUploadPath(uploadId))).toBe(false)
  })

  it('rejects a corrupt mmdb, cleans the staged upload, and never touches the live database', async () => {
    const { app, csrf } = createApp()
    app.route('/', createApiApp())
    const uploadId = await stageMaxmind(new Uint8Array([1, 2, 3]), 'GeoLite2-City.mmdb')

    const res = await uploadGeoip(app, csrf, uploadId)
    expect(res.status).toBe(400)
    expect(existsSync(`${MAXMIND_DB_PATH}.upload`)).toBe(false)
    expect(existsSync(MAXMIND_DB_PATH)).toBe(false)
    expect(await stagedFileExists(stagedUploadPath(uploadId))).toBe(false)
  })

  it('rejects uploads that exceed the body limit', async () => {
    const { app, csrf } = createApp()
    app.route('/', createApiApp())

    const res = await app.request('/rpc/admin/geoip/upload', {
      method: 'POST',
      body: unsafeCast<BodyInit>(
        JSON.stringify(serializeKobatoRpcInput({ uploadId: '550e8400-e29b-41d4-a716-446655440000' })),
      ),
      headers: {
        ...csrf,
        'content-type': 'application/json',
        'Content-Length': String(101 * 1024 * 1024),
      },
    })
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
