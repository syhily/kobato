import type { BlogSession } from '@kobato/server/domains/auth/session-storage'
import type { Mock } from 'vitest'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { sqliteOf } from '@kobato/db/sqlite/database'
import { auditLog } from '@kobato/db/sqlite/schema/config'
import { passkeyCredential } from '@kobato/db/sqlite/schema/passkey'
import { session as sessionTable } from '@kobato/db/sqlite/schema/session'
import { user, verification } from '@kobato/db/sqlite/schema/user'
import { getDatabaseHandle } from '@kobato/server/bootstrap/db-lifecycle'
import { flushAuditLog } from '@kobato/server/domains/audit/services/batcher'
import { issueResetToken } from '@kobato/server/domains/auth/verification-tokens'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { __resetRateLimitsForTests } from '@kobato/server/infra/rate-limit'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeSession } from '@kobato/server/tests/utils/session'
import { makeRouteContext } from '@tests/utils/context'
import { orpcStubCookies } from '@tests/utils/orpc-client-mock'
import bcrypt from 'bcryptjs'
import { and, eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@kobato/api/browser/client', async () => {
  const { createOrpcClientMockModule } = await import('@tests/utils/orpc-client-mock')
  return createOrpcClientMockModule()
})

const db = getTestDb()

const CSRF_TOKEN = 'signin-reset-csrf-token'

const { clientAction } = await import('@/routes/auth/signin')

let testSession: BlogSession
let markSessionDirty: Mock<() => void>

beforeEach(async () => {
  initAllBatchers(getDatabaseHandle())
  await clearAllTables(db)
  await sqliteOf(db).insert(user).values({
    name: 'Gatekeeper',
    email: 'gatekeeper@example.com',
    password: 'not-a-real-hash',
    role: 'admin',
  })
  __resetRateLimitsForTests()
  testSession = makeSession({})
  testSession.set('csrfToken', CSRF_TOKEN)
  markSessionDirty = vi.fn<() => void>()
})

afterEach(async () => {
  await flushAuditLog()
  await resetAllBatchers()
})

async function seedUser(overrides: Record<string, unknown> = {}) {
  const hashed = await bcrypt.hash('OldPassword1', 4)
  const [inserted] = await sqliteOf(db)
    .insert(user)
    .values({
      name: 'tester',
      email: 'tester@example.com',
      password: hashed,
      role: 'visitor',
      ...overrides,
    })
    .returning()
  return inserted!
}

async function callResetAction(body: Record<string, string>): Promise<unknown> {
  const url = new URL('http://localhost/admin/signin?action=resetpassword')
  makeRouteContext({ session: testSession, db, request: new Request(url), markSessionDirty })
  const request = new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...body, csrf_token: CSRF_TOKEN }).toString(),
  })
  try {
    return await clientAction(unsafeCast<Parameters<typeof clientAction>[0]>({ request }))
  } catch (error) {
    if (error instanceof Response) {
      return error
    }
    throw error
  }
}

async function readActionData<T>(promise: Promise<unknown>): Promise<T> {
  const result = unsafeCast<{ data: T } | T>(await promise)
  if (result !== null && typeof result === 'object' && 'data' in unsafeCast<object>(result)) {
    return unsafeCast<{ data: T }>(result).data
  }
  return unsafeCast<T>(result)
}

describe('routes/signin — password-reset session-revocation (real db + tokens)', () => {
  it('returns 链接无效或已过期 when the token does not consume (no session established)', async () => {
    const result = await readActionData<{ error: string | null }>(
      callResetAction({ reset_token: 'bogus-token', password: 'LongEnough1' }),
    )
    expect(result.error).toBe('链接无效或已过期。')
    expect(await sqliteOf(db).select().from(sessionTable)).toHaveLength(0)
  })

  it('revokes every pre-existing session on a successful reset (the §1.2 invariant, on the real table)', async () => {
    const admin = await seedUser({ loginMethod: 'passkey' })
    await sqliteOf(db)
      .insert(passkeyCredential)
      .values({
        userId: admin.id,
        credentialId: 'cred-1',
        publicKey: Buffer.from([1, 2, 3]),
        counter: 0,
        transports: [],
      })
    for (const sid of ['old-sid-1', 'old-sid-2']) {
      await sqliteOf(db)
        .insert(sessionTable)
        .values({
          id: sid,
          userId: admin.id,
          data: {},
          expiresAt: new Date(Date.now() + 3_600_000),
        })
    }
    const { token } = issueResetToken(db, admin.id)

    await callResetAction({ reset_token: token, password: 'LongEnough1' })
    expect(orpcStubCookies().some((cookie) => cookie.startsWith('__session='))).toBe(true)

    const sessions = await sqliteOf(db).select().from(sessionTable)
    expect(sessions).toHaveLength(1)
    expect(sessions[0]!.userId).toBe(admin.id)
    expect(['old-sid-1', 'old-sid-2']).not.toContain(sessions[0]!.id)

    const [row] = await sqliteOf(db).select().from(user).where(eq(user.id, admin.id))
    expect(await bcrypt.compare('LongEnough1', row!.password)).toBe(true)
    expect(row!.loginMethod).toBe('password')
    expect(
      await sqliteOf(db).select().from(passkeyCredential).where(eq(passkeyCredential.userId, admin.id)),
    ).toHaveLength(0)
    const tokens = await sqliteOf(db)
      .select()
      .from(verification)
      .where(and(eq(verification.purpose, 'password-reset'), eq(verification.userId, admin.id)))
    expect(tokens).toHaveLength(0)

    await flushAuditLog()
    const completes = await sqliteOf(db).select().from(auditLog).where(eq(auditLog.action, 'password_reset_complete'))
    expect(completes).toHaveLength(1)
    expect(completes[0]!.resourceId).toBe(String(admin.id))
    const logins = await sqliteOf(db).select().from(auditLog).where(eq(auditLog.action, 'login'))
    expect(logins).toHaveLength(1)
    expect(logins[0]!.resourceId).toBe(sessions[0]!.id)
    expect(logins[0]!.details).toMatchObject({ method: 'credential_rotation' })
  })
})
