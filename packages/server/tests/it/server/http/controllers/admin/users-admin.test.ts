import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { auditLog } from '@kobato/db/sqlite/schema/config'
import { passkeyCredential } from '@kobato/db/sqlite/schema/passkey'
import { user as userTable, verification } from '@kobato/db/sqlite/schema/user'
import { flushAuditLog } from '@kobato/server/domains/audit/batcher'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { assertFormData, assertRecord, assertString } from '@kobato/server/tests/utils/assert'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDatabaseHandle, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeAuthedCtx } from '@kobato/server/tests/utils/mock-ctx'
import { parseRpcJson } from '@kobato/server/tests/utils/rpc-call'
import { installFetch, jsonResponse } from '@kobato/test/fetch'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import z from 'zod'

const rpcResultSchema1 = z.looseObject({ user: z.looseObject({ id: verbatimStringSchema, isMuted: z.boolean() }) })
const rpcResultSchema2 = z.looseObject({ user: z.looseObject({ role: z.union([verbatimStringSchema, z.null()]) }) })
const rpcResultSchema3 = z.looseObject({ success: z.boolean() })
const rpcResultSchema4 = z.looseObject({ user: z.looseObject({ id: verbatimStringSchema, passkeyCount: z.number() }) })

const { RPCHandler } = await import('@orpc/server/fetch')
const { adminUsersRouter } = await import('@kobato/server/http/controllers/admin/users.controller')
const { clearRateLimits } = await import('@kobato/server/infra/rate-limit')
const handler = new RPCHandler(adminUsersRouter)

const db = getTestDb()
const MAILGUN_URL = 'https://api.mailgun.net/v3/mail.test/messages'

beforeEach(async () => {
  await clearAllTables(db)
  initAllBatchers(getTestDatabaseHandle())
  clearRateLimits()
})

afterEach(async () => {
  await flushAuditLog()
  await resetAllBatchers()
})

async function seedViewer(): Promise<number> {
  return seedUser({ name: 'Test User', email: 'test@example.com', role: 'admin' })
}

async function call(path: string, input: unknown, viewerId: number) {
  const result = await handler.handle(
    new Request(`http://localhost/rpc${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ json: input }),
    }),
    { prefix: '/rpc', context: makeAuthedCtx({ role: 'admin', userId: String(viewerId), db }) },
  )
  if (!result.matched) {
    throw new Error(`No route matched for ${path}`)
  }
  return result.response
}

async function seedUser(opts: Partial<typeof userTable.$inferInsert> = {}): Promise<number> {
  const rows = await db
    .insert(userTable)
    .values({
      name: opts.name ?? 'Alice',
      email: opts.email ?? `user-${Math.random().toString(36).slice(2)}@example.com`,
      password: 'hashed',
      role: opts.role ?? 'author',
      ...opts,
    })
    .returning({ id: userTable.id })
  return rows[0]!.id
}

async function userRow(id: number) {
  const rows = await db.select().from(userTable).where(eq(userTable.id, id))
  return rows[0]!
}

async function auditRowsFor(action: string) {
  await flushAuditLog()
  return db.select().from(auditLog).where(eq(auditLog.action, action))
}

function withMailEnabled(bundle: BlogSettingsBundle = TEST_BLOG_SETTINGS_BUNDLE): void {
  setBlogSettingsBundleForTests({
    ...bundle,
    mail: {
      mail: {
        ...TEST_BLOG_SETTINGS_BUNDLE.mail!.mail,
        enabled: true,
        transport: 'mailgun',
        mailgunDomain: 'mail.test',
        mailgunApiKey: 'test-key',
        sender: 'noreply@example.com',
      },
    },
  })
}

function mailgunPayload(init: RequestInit | undefined): { to: string; bcc: string[]; subject: string; html: string } {
  const body = assertFormData(init?.body)
  return {
    to: assertString(body.get('to')),
    bcc: unsafeCast<string[]>(body.getAll('bcc')),
    subject: assertString(body.get('subject')),
    html: assertString(body.get('html')),
  }
}

describe('admin users-admin controller', () => {
  it('mutes a user', async () => {
    const viewerId = await seedViewer()
    const id = await seedUser({ role: 'author' })

    const response = await call('/mute', { id: String(id), muted: true }, viewerId)
    expect(response.status).toBe(200)
    const body = await parseRpcJson(response, rpcResultSchema1)
    expect(body.user.id).toBe(String(id))
    expect(body.user.isMuted).toBe(true)

    const awaited1 = await userRow(id)
    expect(awaited1.isMuted).toBe(true)
    const rows = await auditRowsFor('user_muted')
    expect(rows).toHaveLength(1)
    expect(rows[0]!.resourceId).toBe(String(id))
  })

  it('returns 404 when muting a non-existent user or an admin', async () => {
    const viewerId = await seedViewer()
    const adminId = await seedUser({ role: 'admin' })

    const response = await call('/mute', { id: String(adminId), muted: true }, viewerId)
    expect(response.status).toBe(404)

    const awaited2 = await userRow(adminId)
    expect(awaited2.isMuted).toBe(false)
    expect(await auditRowsFor('user_muted')).toHaveLength(0)
  })

  it('updates a user role', async () => {
    const viewerId = await seedViewer()
    const id = await seedUser({ role: 'author' })

    const response = await call('/updateRole', { id: String(id), role: 'visitor' }, viewerId)
    expect(response.status).toBe(200)
    const body = await parseRpcJson(response, rpcResultSchema2)
    expect(body.user.role).toBe('visitor')

    const awaited3 = await userRow(id)
    expect(awaited3.role).toBe('visitor')
    const rows = await auditRowsFor('user_role_changed')
    expect(rows).toHaveLength(1)
    expect(rows[0]!.resourceId).toBe(String(id))
    expect(rows[0]!.details).toMatchObject({ from: 'author', to: 'visitor' })
  })

  it('invites an author', async () => {
    withMailEnabled()
    const fetchMock = installFetch()
    fetchMock.enqueue(MAILGUN_URL, jsonResponse({ ok: true }))
    const viewerId = await seedViewer()

    const response = await call('/inviteAuthor', { email: 'bob@example.com', name: 'Bob' }, viewerId)
    expect(response.status).toBe(200)
    const body = await parseRpcJson(response, rpcResultSchema3)
    expect(body.success).toBe(true)

    const rows = await db.select().from(userTable).where(eq(userTable.email, 'bob@example.com'))
    expect(rows).toHaveLength(1)
    expect(rows[0]!.role).toBe('author')
    expect(rows[0]!.deletedAt).toBeNull()
    const tokens = await db.select().from(verification).where(eq(verification.userId, rows[0]!.id))
    expect(tokens).toHaveLength(1)

    expect(fetchMock.calls).toHaveLength(1)
    expect(fetchMock.calls[0]!.url).toBe(MAILGUN_URL)
    const payload = mailgunPayload(fetchMock.calls[0]!.init)
    expect(payload.to).toBe('bob@example.com')
    expect(payload.bcc).toEqual(['test@example.com'])
    expect(payload.html).toContain('https://example.com/admin/signin?action=accept-invite')

    const audit = await auditRowsFor('author_invited')
    expect(audit).toHaveLength(1)
    expect(audit[0]!.resourceId).toBe(String(rows[0]!.id))
  })

  it('records author_invite_rolled_back when the invite email fails and the account is rolled back', async () => {
    withMailEnabled()
    const fetchMock = installFetch()
    fetchMock.enqueue(MAILGUN_URL, new Response('boom', { status: 500, statusText: 'Boom' }))
    const viewerId = await seedViewer()

    const response = await call('/inviteAuthor', { email: 'bob@example.com', name: 'Bob' }, viewerId)
    expect(response.status).toBe(500)

    const rows = await db.select().from(userTable).where(eq(userTable.email, 'bob@example.com'))
    expect(rows).toHaveLength(1)
    expect(rows[0]!.deletedAt).not.toBeNull()

    expect(fetchMock.calls).toHaveLength(1)

    const rolledBack = await auditRowsFor('author_invite_rolled_back')
    expect(rolledBack).toHaveLength(1)
    expect(rolledBack[0]!.resourceType).toBe('user')
    expect(rolledBack[0]!.resourceId).toBe(String(rows[0]!.id))
    expect(rolledBack[0]!.details).toMatchObject({
      email: '{E}bob@example.com{/E}',
      reason: 'upstream',
      message: '500 Boom',
    })
    expect(await auditRowsFor('author_invited')).toHaveLength(0)

    const errorBody = assertRecord(await response.json())
    const serialized = JSON.stringify(errorBody)
    expect(serialized).toContain('users.error.mailFailedRolledBack')
    expect(serialized).not.toContain('"params"')
    expect(serialized).not.toContain('"userId"')
    expect(serialized).not.toContain('bob@example.com')
    expect(serialized).not.toContain('500 Boom')
  })

  it('rejects an invite when rate limited', async () => {
    withMailEnabled({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      rateLimit: {
        ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!,
        invite: { windowSeconds: 60, maxAttempts: 1 },
      },
    })
    const fetchMock = installFetch()
    fetchMock.enqueue(MAILGUN_URL, jsonResponse({ ok: true }))
    const viewerId = await seedViewer()

    const awaited4 = await call('/inviteAuthor', { email: 'bob@example.com', name: 'Bob' }, viewerId)
    expect(awaited4.status).toBe(200)

    const response = await call('/inviteAuthor', { email: 'bob@example.com', name: 'Bob' }, viewerId)
    expect(response.status).toBe(429)

    expect(fetchMock.calls).toHaveLength(1)
    expect(await db.select().from(userTable).where(eq(userTable.email, 'bob@example.com'))).toHaveLength(1)
  })

  it('sends a password reset', async () => {
    withMailEnabled()
    const id = await seedUser({ name: 'Alice', email: 'alice@example.com' })
    const fetchMock = installFetch()
    fetchMock.enqueue(MAILGUN_URL, jsonResponse({ ok: true }))

    const viewerId = await seedViewer()
    const response = await call('/sendPasswordReset', { email: 'alice@example.com' }, viewerId)
    expect(response.status).toBe(200)
    const body = await parseRpcJson(response, rpcResultSchema3)
    expect(body.success).toBe(true)

    const tokens = await db.select().from(verification).where(eq(verification.userId, id))
    expect(tokens).toHaveLength(1)

    expect(fetchMock.calls).toHaveLength(1)
    const payload = mailgunPayload(fetchMock.calls[0]!.init)
    expect(payload.to).toBe('alice@example.com')
    expect(payload.html).toContain('https://example.com/admin/signin?action=resetpassword')

    const audit = await auditRowsFor('password_reset_sent')
    expect(audit).toHaveLength(1)
    expect(audit[0]!.resourceId).toBe(String(id))
  })

  it('clears passkeys for a user', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      security: {
        csrf: TEST_BLOG_SETTINGS_BUNDLE.security!.csrf!,
        cors: TEST_BLOG_SETTINGS_BUNDLE.security!.cors!,
        passkey: { enabled: true },
      },
    })
    const id = await seedUser({ role: 'author' })
    await db.insert(passkeyCredential).values([
      { userId: id, credentialId: 'cred-1', publicKey: Buffer.from('k1') },
      { userId: id, credentialId: 'cred-2', publicKey: Buffer.from('k2') },
    ])

    const viewerId = await seedViewer()
    const response = await call('/clearPasskeys', { id: String(id) }, viewerId)
    expect(response.status).toBe(200)
    const body = await parseRpcJson(response, rpcResultSchema4)
    expect(body.user.id).toBe(String(id))
    expect(body.user.passkeyCount).toBe(0)

    expect(await db.select().from(passkeyCredential).where(eq(passkeyCredential.userId, id))).toHaveLength(0)

    const audit = await auditRowsFor('passkeys_cleared')
    expect(audit).toHaveLength(1)
    expect(audit[0]!.resourceId).toBe(String(id))
  })

  it('rejects clearPasskeys when the passkey switch is off', async () => {
    const id = await seedUser({ role: 'author' })

    const viewerId = await seedViewer()
    const response = await call('/clearPasskeys', { id: String(id) }, viewerId)
    expect(response.status).toBe(400)
    expect(await auditRowsFor('passkeys_cleared')).toHaveLength(0)
  })
})
