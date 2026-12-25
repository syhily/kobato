import type { AdminUploadCreateInput } from '@kobato/api/contracts/admin/uploads'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { BlogSession } from '@kobato/server/domains/identity/types'

import { BACKUP_FILE_MAX_BYTES } from '@kobato/api/contracts/account/setup'
import { BRANDING_UPLOAD_MAX_BYTES } from '@kobato/api/contracts/admin/branding'
import { CANVAS_FONT_MAX_BYTES, FONT_MAX_BYTES } from '@kobato/api/contracts/admin/fonts'
import { MAXMIND_MAX_BYTES } from '@kobato/api/contracts/admin/geoip'
import {
  TUS_BASE_PATHS,
  UPLOAD_INCOMPLETE_TTL_MS,
  UPLOAD_MAX_CHUNK_BYTES,
  UPLOAD_MAX_PENDING_PER_OWNER,
  UPLOAD_STAGING_MAX_BYTES,
  uploadChunkSize,
} from '@kobato/api/contracts/primitives'
import { limitsDefaults } from '@kobato/api/floor/settings/sections/limits'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { clearRateLimits, ipRateLimitKey, tryKeyedRateLimit } from '@kobato/server/infra/rate-limit'
import { createStagedUpload, readStagedUpload } from '@kobato/server/infra/uploads/staged-uploads'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { adminSession, authorSession, emptySession } from '@kobato/server/tests/utils/session'
import {
  MIB,
  STAGED_UPLOADS_T0 as T0,
  adminUploadPayload,
  armStagedUploadsForTests,
  disarmStagedUploadsForTests,
} from '@kobato/server/tests/utils/staged-uploads'
import { createRpcApp, rpcFailure, rpcPost, rpcTicket } from '@kobato/server/tests/utils/tus-harness'
import { randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const db = getTestDb()

const CREATE_PATH = '/rpc/admin/uploads/create'

const IMAGE_FACTS = { fileName: 'cat.png', contentType: 'image/png', byteLength: 1024 }
const GENERIC_IMAGE_METADATA = { kind: 'generic', note: undefined } as const

function facts(byteLength: number, contentType = 'application/octet-stream'): AdminUploadCreateInput['file'] {
  return { fileName: 'payload.bin', contentType, byteLength }
}

const ADMIN_INPUTS: readonly AdminUploadCreateInput[] = [
  { kind: 'image', file: IMAGE_FACTS, metadata: GENERIC_IMAGE_METADATA },
  { kind: 'font', file: facts(1024, 'font/ttf'), familyName: 'Inter' },
  { kind: 'canvasFont', file: facts(1024, 'font/ttf'), slot: 'og' },
  { kind: 'branding', file: facts(1024, 'image/svg+xml'), slot: 'logoSvg' },
  { kind: 'maxmind', file: facts(1024) },
  { kind: 'backup', file: facts(1024) },
]

const AUTHOR_REFUSALS: readonly AdminUploadCreateInput[] = [
  { kind: 'image', file: IMAGE_FACTS, metadata: { kind: 'category', slug: 'news', note: undefined } },
  ...ADMIN_INPUTS.slice(1),
]

let uploadsRoot: string

beforeEach(async () => {
  await clearAllTables(db)
  clearRateLimits()
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  uploadsRoot = await armStagedUploadsForTests()
})

afterEach(async () => {
  await disarmStagedUploadsForTests(uploadsRoot)
})

function createApp(session: BlogSession) {
  return createRpcApp(db, session)
}

async function seedAdminSidecar(ownerKey: string, byteLength: number): Promise<string> {
  const id = randomUUID()
  await writeFile(
    join(uploadsRoot, `${id}.json`),
    JSON.stringify({
      v: 1,
      id,
      scope: 'admin',
      ownerKey,
      payload: adminUploadPayload(byteLength),
      createdAt: T0.toISOString(),
      expiresAt: new Date(T0.getTime() + UPLOAD_INCOMPLETE_TTL_MS).toISOString(),
    }),
  )
  return id
}

describe('admin uploads create — authorization and payload', () => {
  it('answers unauthorized without a viewer', async () => {
    const { app, csrf } = createApp(emptySession())

    const res = await rpcPost(app, CREATE_PATH, csrf, ADMIN_INPUTS[0])

    expect(res.status).toBe(401)
    expect(await rpcFailure(res)).toEqual({ code: 'UNAUTHORIZED', messageKey: 'error.api.unauthorized' })
  })

  it('lets an author create a generic image and returns its ticket', async () => {
    const { app, csrf } = createApp(authorSession())

    const ticket = await rpcTicket(await rpcPost(app, CREATE_PATH, csrf, ADMIN_INPUTS[0]))

    expect(ticket.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(ticket.uploadUrl).toBe(`${TUS_BASE_PATHS.admin}/${ticket.id}`)
    expect(ticket.chunkSize).toBe(uploadChunkSize(limitsDefaults.maxRequestBodySize))
    expect(ticket.expiresAt).toBe(new Date(T0.getTime() + UPLOAD_INCOMPLETE_TTL_MS).toISOString())
  })

  it('refuses an author for a non-generic image and every non-image kind with the requireRole message', async () => {
    const { app, csrf } = createApp(authorSession())

    for (const input of AUTHOR_REFUSALS) {
      const res = await rpcPost(app, CREATE_PATH, csrf, input)
      expect(res.status).toBe(403)
      expect(await rpcFailure(res)).toEqual({ code: 'FORBIDDEN', messageKey: 'error.api.insufficientPermissions' })
    }
  })

  it('lets an admin create every kind', async () => {
    const { app, csrf } = createApp(adminSession())

    for (const input of ADMIN_INPUTS) {
      await rpcTicket(await rpcPost(app, CREATE_PATH, csrf, input))
    }
  })

  it('answers unknownSlot for a branding slot outside the registry', async () => {
    const { app, csrf } = createApp(adminSession())

    const res = await rpcPost(app, CREATE_PATH, csrf, { kind: 'branding', file: facts(1024), slot: 'nope' })

    expect(res.status).toBe(400)
    expect(await rpcFailure(res)).toEqual({ code: 'BAD_REQUEST', messageKey: 'branding.error.unknownSlot' })
  })

  it('answers unsupportedFormat for an image MIME type outside the allowlist', async () => {
    const { app, csrf } = createApp(adminSession())

    const res = await rpcPost(app, CREATE_PATH, csrf, {
      kind: 'image',
      file: { fileName: 'cat.png', contentType: 'text/plain', byteLength: 1024 },
      metadata: GENERIC_IMAGE_METADATA,
    })

    expect(res.status).toBe(400)
    expect(await rpcFailure(res)).toEqual({ code: 'BAD_REQUEST', messageKey: 'images.error.unsupportedFormat' })
  })

  it.each([
    [
      'image',
      {
        kind: 'image',
        file: { fileName: 'cat.png', contentType: 'image/png', byteLength: 8 * MIB + 1 },
        metadata: GENERIC_IMAGE_METADATA,
      },
      'images.error.tooLarge',
    ],
    [
      'font',
      { kind: 'font', file: facts(FONT_MAX_BYTES + 1, 'font/ttf'), familyName: 'Inter' },
      'fonts.error.packageTooLarge',
    ],
    [
      'canvasFont',
      { kind: 'canvasFont', file: facts(CANVAS_FONT_MAX_BYTES + 1, 'font/ttf'), slot: 'og' },
      'common.error.uploadTooLarge',
    ],
    [
      'branding',
      { kind: 'branding', file: facts(BRANDING_UPLOAD_MAX_BYTES + 1, 'image/svg+xml'), slot: 'logoSvg' },
      'common.error.uploadTooLarge',
    ],
    ['maxmind', { kind: 'maxmind', file: facts(MAXMIND_MAX_BYTES + 1) }, 'common.error.uploadTooLarge'],
    ['backup', { kind: 'backup', file: facts(BACKUP_FILE_MAX_BYTES + 1) }, 'backup.error.uploadTooLarge'],
  ] as ReadonlyArray<[string, AdminUploadCreateInput, string]>)(
    'answers 413 %s with its localized message when the facts pass the kind limit',
    async (kind, input, messageKey) => {
      const { app, csrf } = createApp(adminSession())
      if (kind === 'image') {
        setBlogSettingsBundleForTests({
          ...TEST_BLOG_SETTINGS_BUNDLE,
          assets: { ...TEST_BLOG_SETTINGS_BUNDLE.assets!, upload: { maxBytes: 8 * MIB, jpegQuality: 82 } },
        })
      }

      const res = await rpcPost(app, CREATE_PATH, csrf, input)

      expect(res.status).toBe(413)
      expect(await rpcFailure(res)).toEqual({ code: 'PAYLOAD_TOO_LARGE', messageKey })
    },
  )
})

describe('admin uploads create — admission and rate limit', () => {
  it('answers tooManyPending when the owner cap is exhausted and nothing is idle enough to evict', async () => {
    const { app, csrf } = createApp(adminSession())
    for (let index = 0; index < UPLOAD_MAX_PENDING_PER_OWNER; index += 1) {
      await seedAdminSidecar('1', 1024)
    }

    const res = await rpcPost(app, CREATE_PATH, csrf, ADMIN_INPUTS[5])

    expect(res.status).toBe(429)
    expect(await rpcFailure(res)).toEqual({ code: 'TOO_MANY_REQUESTS', messageKey: 'uploads.error.tooManyPending' })
  })

  it('answers stagingFull when the global reserved-byte quota is exhausted and nothing is idle enough to evict', async () => {
    const { app, csrf } = createApp(adminSession())
    await seedAdminSidecar('other-owner', UPLOAD_STAGING_MAX_BYTES - 512)

    const res = await rpcPost(app, CREATE_PATH, csrf, ADMIN_INPUTS[5])

    expect(res.status).toBe(429)
    expect(await rpcFailure(res)).toEqual({ code: 'TOO_MANY_REQUESTS', messageKey: 'uploads.error.stagingFull' })
  })

  it('rate limits create per IP with its own bucket', async () => {
    const { app, csrf } = createApp(adminSession())
    for (let index = 0; index < 120; index += 1) {
      await tryKeyedRateLimit(ipRateLimitKey('upload-create', '127.0.0.1'), { windowSeconds: 3600, maxAttempts: 120 })
    }

    const res = await rpcPost(app, CREATE_PATH, csrf, ADMIN_INPUTS[0])

    expect(res.status).toBe(429)
    expect(await rpcFailure(res)).toEqual({ code: 'TOO_MANY_REQUESTS', messageKey: 'error.api.rateLimited' })
  })

  it('returns the chunk size capped at 32 MiB when the configured body limit exceeds it', async () => {
    const { app, csrf } = createApp(adminSession())
    setBlogSettingsBundleForTests(
      testFixture<BlogSettingsBundle>({
        ...TEST_BLOG_SETTINGS_BUNDLE,
        limits: { ...limitsDefaults, maxRequestBodySize: 100 * MIB },
      }),
    )

    const ticket = await rpcTicket(await rpcPost(app, CREATE_PATH, csrf, ADMIN_INPUTS[0]))

    expect(ticket.chunkSize).toBe(UPLOAD_MAX_CHUNK_BYTES)
  })
})

describe('admin uploads append, status and terminate', () => {
  it('answers badRequest when append is called without the plugin-provided stream', async () => {
    const { app, csrf } = createApp(adminSession())
    const ticket = await rpcTicket(await rpcPost(app, CREATE_PATH, csrf, ADMIN_INPUTS[5]))

    const res = await rpcPost(app, '/rpc/admin/uploads/append', csrf, { id: ticket.id, offset: 0 })

    expect(res.status).toBe(400)
    expect(await rpcFailure(res)).toEqual({ code: 'BAD_REQUEST', messageKey: 'error.api.badRequest' })
  })

  it('answers notFound for a missing id on a streamless append before the stream check', async () => {
    const { app, csrf } = createApp(adminSession())

    const res = await rpcPost(app, '/rpc/admin/uploads/append', csrf, { id: randomUUID(), offset: 0 })

    expect(res.status).toBe(404)
    expect(await rpcFailure(res)).toEqual({ code: 'NOT_FOUND', messageKey: 'uploads.error.notFound' })
  })

  it('answers notFound for another owner on a streamless append before the stream check', async () => {
    const { app, csrf } = createApp(adminSession())
    const ticket = await rpcTicket(await rpcPost(app, CREATE_PATH, csrf, ADMIN_INPUTS[5]))
    const otherApp = createApp(authorSession())

    const res = await rpcPost(otherApp.app, '/rpc/admin/uploads/append', otherApp.csrf, { id: ticket.id, offset: 0 })

    expect(res.status).toBe(404)
    expect(await rpcFailure(res)).toEqual({ code: 'NOT_FOUND', messageKey: 'uploads.error.notFound' })
  })

  it('answers gone for an expired id on a streamless append before the stream check', async () => {
    const { app, csrf } = createApp(adminSession())
    const ticket = await rpcTicket(await rpcPost(app, CREATE_PATH, csrf, ADMIN_INPUTS[5]))
    vi.setSystemTime(T0.getTime() + UPLOAD_INCOMPLETE_TTL_MS + 60_000)

    const res = await rpcPost(app, '/rpc/admin/uploads/append', csrf, { id: ticket.id, offset: 0 })

    expect(res.status).toBe(410)
    expect(await rpcFailure(res)).toEqual({ code: 'GONE', messageKey: 'uploads.error.expired' })
  })

  it('answers conflict for a mismatched offset on a streamless append before the stream check', async () => {
    const { app, csrf } = createApp(adminSession())
    const ticket = await rpcTicket(await rpcPost(app, CREATE_PATH, csrf, ADMIN_INPUTS[5]))

    const res = await rpcPost(app, '/rpc/admin/uploads/append', csrf, { id: ticket.id, offset: 512 })

    expect(res.status).toBe(409)
    expect(await rpcFailure(res)).toEqual({ code: 'CONFLICT', messageKey: 'uploads.error.offsetMismatch' })
  })

  it('reports the staged offset, declared length and the current chunk size on status', async () => {
    const { app, csrf } = createApp(adminSession())
    const ticket = await rpcTicket(await rpcPost(app, CREATE_PATH, csrf, ADMIN_INPUTS[5]))

    const res = await rpcPost(app, '/rpc/admin/uploads/status', csrf, { id: ticket.id })

    expect(res.status).toBe(200)
    expect(testFixture<{ json: { offset: number; length: number; chunkSize: number } }>(await res.json()).json).toEqual(
      {
        offset: 0,
        length: 1024,
        chunkSize: uploadChunkSize(limitsDefaults.maxRequestBodySize),
      },
    )
  })

  it.each(['status', 'terminate'] as const)('answers notFound for a missing id on %s', async (procedure) => {
    const { app, csrf } = createApp(adminSession())

    const res = await rpcPost(app, `/rpc/admin/uploads/${procedure}`, csrf, { id: randomUUID() })

    expect(res.status).toBe(404)
    expect(await rpcFailure(res)).toEqual({ code: 'NOT_FOUND', messageKey: 'uploads.error.notFound' })
  })

  it.each(['status', 'terminate'] as const)('answers notFound for another owner on %s', async (procedure) => {
    const { app, csrf } = createApp(adminSession())
    const ticket = await rpcTicket(await rpcPost(app, CREATE_PATH, csrf, ADMIN_INPUTS[5]))
    const otherApp = createApp(authorSession())

    const res = await rpcPost(otherApp.app, `/rpc/admin/uploads/${procedure}`, otherApp.csrf, { id: ticket.id })

    expect(res.status).toBe(404)
    expect(await rpcFailure(res)).toEqual({ code: 'NOT_FOUND', messageKey: 'uploads.error.notFound' })
  })

  it.each(['status', 'terminate'] as const)('answers notFound for another scope on %s', async (procedure) => {
    const { app, csrf } = createApp(adminSession())
    const setupRecord = await createStagedUpload({
      scope: 'account-setup',
      ownerKey: '1',
      payload: adminUploadPayload(1024),
    })

    const res = await rpcPost(app, `/rpc/admin/uploads/${procedure}`, csrf, { id: setupRecord.id })

    expect(res.status).toBe(404)
    expect(await rpcFailure(res)).toEqual({ code: 'NOT_FOUND', messageKey: 'uploads.error.notFound' })
  })

  it('answers gone once the incomplete upload passed its 72 hour expiry', async () => {
    const { app, csrf } = createApp(adminSession())
    const ticket = await rpcTicket(await rpcPost(app, CREATE_PATH, csrf, ADMIN_INPUTS[5]))
    vi.setSystemTime(T0.getTime() + UPLOAD_INCOMPLETE_TTL_MS + 60_000)

    const res = await rpcPost(app, '/rpc/admin/uploads/status', csrf, { id: ticket.id })

    expect(res.status).toBe(410)
    expect(await rpcFailure(res)).toEqual({ code: 'GONE', messageKey: 'uploads.error.expired' })
  })

  it('removes the staged record on terminate', async () => {
    const { app, csrf } = createApp(adminSession())
    const ticket = await rpcTicket(await rpcPost(app, CREATE_PATH, csrf, ADMIN_INPUTS[5]))

    const res = await rpcPost(app, '/rpc/admin/uploads/terminate', csrf, { id: ticket.id })

    expect(res.status).toBe(200)
    expect(await readStagedUpload(ticket.id)).toBeNull()
  })
})
