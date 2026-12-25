import type { Env } from '@kobato/server/http/hono-env'

import { BACKUP_FILE_MAX_BYTES } from '@kobato/api/contracts/account/setup'
import { TUS_VERSION } from '@kobato/api/contracts/primitives'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { createKobatoApp } from '@kobato/server/http/kobato-app'
import { createStagedUpload, stagedUploadPath } from '@kobato/server/infra/uploads/staged-uploads'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import {
  adminUploadPayload,
  armStagedUploadsForTests,
  disarmStagedUploadsForTests,
} from '@kobato/server/tests/utils/staged-uploads'
import { seedAdminSession } from '@kobato/server/tests/utils/tus-harness'
import { Hono } from 'hono'
import { rmSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

const UUID = '0123456789abcdef0123456789abcdef0123'
const ORIGIN = 'http://localhost:3000'

let uploadsRoot: string

beforeEach(async () => {
  await clearAllTables(db)
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  uploadsRoot = await armStagedUploadsForTests({ fakeTimers: false })
})

afterEach(async () => {
  await disarmStagedUploadsForTests(uploadsRoot)
})

function app(): Hono<Env> {
  return createKobatoApp()
}

function corsEnabled(): void {
  setBlogSettingsBundleForTests({
    ...TEST_BLOG_SETTINGS_BUNDLE,
    security: {
      ...TEST_BLOG_SETTINGS_BUNDLE.security!,
      cors: { ...TEST_BLOG_SETTINGS_BUNDLE.security!.cors, enabled: true, origins: [ORIGIN] },
    },
  })
}

describe('tus on the fully configured kobato app', () => {
  it('answers a CORS preflight with the capability headers on a not-installed instance', async () => {
    corsEnabled()
    const res = await app().request(`/rpc/tus/admin/${UUID}`, {
      method: 'OPTIONS',
      headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'PATCH' },
    })

    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN)
    expect(res.headers.get('tus-version')).toBe(TUS_VERSION)
    expect(res.headers.get('tus-extension')).toBe('termination,expiration')
    expect(res.headers.get('tus-max-size')).toBe(String(BACKUP_FILE_MAX_BYTES))
  })

  it('decorates the install-gate response for the admin tus base path on a not-installed instance', async () => {
    const res = await app().request(`/rpc/tus/admin/${UUID}`, {
      method: 'DELETE',
      headers: { 'Tus-Resumable': TUS_VERSION },
    })

    expect(res.status).toBe(503)
    expect(res.headers.get('tus-resumable')).toBe(TUS_VERSION)
    const body = testFixture<{ error: { code: string; descriptor: { messageKey: string } } }>(await res.json())
    expect(body.error.descriptor.messageKey).toBe('error.api.serviceUnavailable')
  })

  it('lets the setup tus base path pass the install gate and reach the setup guard', async () => {
    const options = await app().request(`/rpc/tus/account/setup/${UUID}`, { method: 'OPTIONS' })
    expect(options.status).toBe(204)
    expect(options.headers.get('tus-version')).toBe(TUS_VERSION)

    const head = await app().request(`/rpc/tus/account/setup/${UUID}`, {
      method: 'HEAD',
      headers: { 'Tus-Resumable': TUS_VERSION },
    })
    expect(head.status).toBe(403)
    expect(head.headers.get('tus-resumable')).toBe(TUS_VERSION)
  })

  it('answers an early body-limit 413 with the protocol headers on an installed instance', async () => {
    const { cookie, csrf } = await seedAdminSession(db, 'kobato-app-csrf')
    const record = await createStagedUpload({ scope: 'admin', ownerKey: '1', payload: adminUploadPayload(64) })

    const request = new Request(
      `http://localhost/rpc/tus/admin/${record.id}`,
      testFixture<RequestInit>({
        method: 'PATCH',
        headers: new Headers({
          'Tus-Resumable': TUS_VERSION,
          'Content-Type': 'application/offset+octet-stream',
          'Upload-Offset': '0',
          Cookie: cookie,
          'X-CSRF-Token': csrf,
          'Content-Length': String(10 * 1024 * 1024 + 1),
        }),
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array(4))
            controller.close()
          },
        }),
        duplex: 'half',
      }),
    )

    const res = await app().request(request)

    expect(res.status).toBe(413)
    expect(res.headers.get('tus-resumable')).toBe(TUS_VERSION)
    const body = testFixture<{ error: { code: string; descriptor: { messageKey: string } } }>(await res.json())
    expect(body.error.code).toBe('PAYLOAD_TOO_LARGE')
    expect(body.error.descriptor.messageKey).toBe('error.api.payloadTooLarge')
  })

  it('keeps the protocol headers on a thrown error from the append procedure', async () => {
    const { cookie, csrf } = await seedAdminSession(db, 'kobato-app-csrf')
    const record = await createStagedUpload({ scope: 'admin', ownerKey: '1', payload: adminUploadPayload(64) })
    rmSync(stagedUploadPath(record.id))

    const request = new Request(
      `http://localhost/rpc/tus/admin/${record.id}`,
      testFixture<RequestInit>({
        method: 'PATCH',
        headers: {
          'Tus-Resumable': TUS_VERSION,
          'Content-Type': 'application/offset+octet-stream',
          'Upload-Offset': '0',
          Cookie: cookie,
          'X-CSRF-Token': csrf,
        },
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array(4))
            controller.close()
          },
        }),
        duplex: 'half',
      }),
    )

    const res = await app().request(request)

    expect(res.status).toBe(500)
    expect(res.headers.get('tus-resumable')).toBe(TUS_VERSION)
    const body = testFixture<{ json: { code: string } }>(await res.json())
    expect(body.json.code).toBe('INTERNAL_SERVER_ERROR')
  })
})
