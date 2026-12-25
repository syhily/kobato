import type { BlogSession } from '@kobato/server/domains/identity/types'

import { BACKUP_FILE_MAX_BYTES } from '@kobato/api/contracts/account/setup'
import { TUS_BASE_PATHS, UPLOAD_INCOMPLETE_TTL_MS, uploadChunkSize } from '@kobato/api/contracts/primitives'
import { limitsDefaults } from '@kobato/api/floor/settings/sections/limits'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { createSession } from '@kobato/server/domains/identity/session-storage'
import { getSetupToken } from '@kobato/server/domains/identity/setup-token'
import { sha256 as setupTokenFingerprint } from '@kobato/server/infra/crypto/tokens'
import { clearRateLimits, ipRateLimitKey, tryKeyedRateLimit } from '@kobato/server/infra/rate-limit'
import { createStagedUpload, readStagedUpload } from '@kobato/server/infra/uploads/staged-uploads'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeSession } from '@kobato/server/tests/utils/session'
import {
  STAGED_UPLOADS_T0 as T0,
  adminUploadPayload,
  armStagedUploadsForTests,
  disarmStagedUploadsForTests,
  setupUploadPayload,
} from '@kobato/server/tests/utils/staged-uploads'
import { createRpcApp, rpcFailure, rpcPost, rpcTicket } from '@kobato/server/tests/utils/tus-harness'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

const UPLOADS_BASE = '/rpc/account/setup/uploads'

let uploadsRoot: string

beforeEach(async () => {
  await clearAllTables(db)
  clearRateLimits()
  uploadsRoot = await armStagedUploadsForTests()
})

afterEach(async () => {
  await disarmStagedUploadsForTests(uploadsRoot)
})

function createApp(session: BlogSession) {
  return createRpcApp(db, session)
}

async function verifiedSessionFor(token: string): Promise<BlogSession> {
  return makeSession({
    csrfToken: 'setup-csrf',
    setupTokenVerified: true,
    setupTokenVerifiedFor: setupTokenFingerprint(token),
  })
}

async function verifiedApp() {
  const token = await getSetupToken(db)
  return { ...createApp(await verifiedSessionFor(token)), token }
}

describe('setup uploads — guard', () => {
  it.each(['create', 'append', 'status', 'terminate'] as const)(
    'refuses %s before install without a verified setup token',
    async (procedure) => {
      const { app, csrf } = createApp(makeSession({ csrfToken: 'setup-csrf' }))
      const input =
        procedure === 'create'
          ? setupUploadPayload(1024)
          : procedure === 'append'
            ? { id: randomUUID(), offset: 0 }
            : { id: randomUUID() }

      const res = await rpcPost(app, `${UPLOADS_BASE}/${procedure}`, csrf, input)

      expect(res.status).toBe(403)
      expect(await rpcFailure(res)).toEqual({ code: 'FORBIDDEN', messageKey: 'backup.error.setupTokenIncomplete' })
    },
  )

  it('answers tokenExpired when the verified session no longer matches the live token', async () => {
    const { app, csrf } = createApp(await verifiedSessionFor('stale-token'))
    await getSetupToken(db)

    const res = await rpcPost(app, `${UPLOADS_BASE}/status`, csrf, { id: randomUUID() })

    expect(res.status).toBe(403)
    expect(await rpcFailure(res)).toEqual({ code: 'FORBIDDEN', messageKey: 'auth.setup.error.tokenExpired' })
  })
})

describe('setup uploads — procedures', () => {
  it('runs the four procedures with account-setup ownership for a verified setup session', async () => {
    const { app, csrf } = await verifiedApp()

    const ticket = await rpcTicket(await rpcPost(app, `${UPLOADS_BASE}/create`, csrf, setupUploadPayload(1024)))

    expect(ticket.uploadUrl).toBe(`${TUS_BASE_PATHS['account-setup']}/${ticket.id}`)
    expect(ticket.chunkSize).toBe(uploadChunkSize(limitsDefaults.maxRequestBodySize))
    expect(ticket.expiresAt).toBe(new Date(T0.getTime() + UPLOAD_INCOMPLETE_TTL_MS).toISOString())

    const status = await rpcPost(app, `${UPLOADS_BASE}/status`, csrf, { id: ticket.id })
    expect(status.status).toBe(200)
    expect(
      testFixture<{ json: { offset: number; length: number; chunkSize: number } }>(await status.json()).json,
    ).toEqual({ offset: 0, length: 1024, chunkSize: uploadChunkSize(limitsDefaults.maxRequestBodySize) })

    const append = await rpcPost(app, `${UPLOADS_BASE}/append`, csrf, { id: ticket.id, offset: 0 })
    expect(append.status).toBe(400)
    expect(await rpcFailure(append)).toEqual({ code: 'BAD_REQUEST', messageKey: 'error.api.badRequest' })

    const terminate = await rpcPost(app, `${UPLOADS_BASE}/terminate`, csrf, { id: ticket.id })
    expect(terminate.status).toBe(200)
    expect(await readStagedUpload(ticket.id)).toBeNull()
  })

  it.each(['append', 'status', 'terminate'] as const)(
    'answers notFound for another setup session on %s',
    async (procedure) => {
      const { app, csrf, token } = await verifiedApp()
      const ticket = await rpcTicket(await rpcPost(app, `${UPLOADS_BASE}/create`, csrf, setupUploadPayload(1024)))
      const other = createApp(
        createSession('other-session', {
          csrfToken: 'other-csrf',
          setupTokenVerified: true,
          setupTokenVerifiedFor: setupTokenFingerprint(token),
        }),
      )

      const input = procedure === 'append' ? { id: ticket.id, offset: 0 } : { id: ticket.id }
      const res = await rpcPost(other.app, `${UPLOADS_BASE}/${procedure}`, other.csrf, input)

      expect(res.status).toBe(404)
      expect(await rpcFailure(res)).toEqual({ code: 'NOT_FOUND', messageKey: 'uploads.error.notFound' })
    },
  )

  it('answers notFound for a missing id on a streamless append before the stream check', async () => {
    const { app, csrf } = await verifiedApp()

    const res = await rpcPost(app, `${UPLOADS_BASE}/append`, csrf, { id: randomUUID(), offset: 0 })

    expect(res.status).toBe(404)
    expect(await rpcFailure(res)).toEqual({ code: 'NOT_FOUND', messageKey: 'uploads.error.notFound' })
  })

  it('answers notFound when the id belongs to the admin scope', async () => {
    const { app, csrf } = await verifiedApp()
    const adminRecord = await createStagedUpload({
      scope: 'admin',
      ownerKey: 'test-session',
      payload: adminUploadPayload(1024),
    })

    const res = await rpcPost(app, `${UPLOADS_BASE}/status`, csrf, { id: adminRecord.id })

    expect(res.status).toBe(404)
    expect(await rpcFailure(res)).toEqual({ code: 'NOT_FOUND', messageKey: 'uploads.error.notFound' })
  })

  it('answers 413 with the backup message when the declared size passes the backup limit', async () => {
    const { app, csrf } = await verifiedApp()

    const res = await rpcPost(app, `${UPLOADS_BASE}/create`, csrf, setupUploadPayload(BACKUP_FILE_MAX_BYTES + 1))

    expect(res.status).toBe(413)
    expect(await rpcFailure(res)).toEqual({ code: 'PAYLOAD_TOO_LARGE', messageKey: 'backup.error.uploadTooLarge' })
  })

  it('rate limits setup create per IP with its own bucket', async () => {
    const { app, csrf } = await verifiedApp()
    for (let index = 0; index < 5; index += 1) {
      await tryKeyedRateLimit(ipRateLimitKey('setup-upload-create', '127.0.0.1'), {
        windowSeconds: 3600,
        maxAttempts: 5,
      })
    }

    const res = await rpcPost(app, `${UPLOADS_BASE}/create`, csrf, setupUploadPayload(1024))

    expect(res.status).toBe(429)
    expect(await rpcFailure(res)).toEqual({ code: 'TOO_MANY_REQUESTS', messageKey: 'error.api.rateLimited' })
  })
})
