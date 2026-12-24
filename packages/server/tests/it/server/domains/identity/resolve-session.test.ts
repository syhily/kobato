import { session as sessionTable } from '@kobato/db/sqlite/schema/session'
import { resolveSessionContext } from '@kobato/server/domains/identity/primitives'
import { commitSession, createSession } from '@kobato/server/domains/identity/session-storage'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
})

async function writeSessionWithRawData(
  rawData: (typeof sessionTable.$inferInsert)['data'],
): Promise<{ cookie: string; sid: string }> {
  const sid = crypto.randomUUID()
  const setCookie = await commitSession(db, createSession(sid, {}))
  await db.update(sessionTable).set({ data: rawData }).where(eq(sessionTable.id, sid))
  return { cookie: setCookie.split(';')[0]!, sid }
}

function requestWithCookie(cookie: string): Request {
  return new Request('http://localhost/', { headers: { Cookie: cookie } })
}

describe('auth/primitives — resolveSessionContext', () => {
  it('ignores a stored session whose user lacks a valid role instead of upgrading it from the database', async () => {
    const { cookie } = await writeSessionWithRawData({
      user: { id: '1', name: 'legacy', email: 'legacy@example.com', website: null },
    })
    const result = await resolveSessionContext(db, requestWithCookie(cookie))
    expect(result.user).toBeUndefined()
    expect(result.session.get('user')).toBeUndefined()
  })

  it('resolves a valid modern session without dirtying it', async () => {
    const modernUser = {
      id: '999999',
      name: 'modern',
      email: 'modern@example.com',
      website: null,
      role: 'admin' as const,
    }
    const { cookie, sid } = await writeSessionWithRawData({ user: modernUser })
    const result = await resolveSessionContext(db, requestWithCookie(cookie))
    expect(result.dirty).toBe(false)
    expect(result.user).toEqual(modernUser)

    const [row] = await db.select().from(sessionTable).where(eq(sessionTable.id, sid))
    expect(row!.lastActiveAt).not.toBeNull()
  })

  it('clears an expired session user and marks the context dirty', async () => {
    const { cookie } = await writeSessionWithRawData({
      user: { id: '1', name: 'admin', email: 'a@e.com', website: null, role: 'admin' },
      absoluteExpiry: Date.now() - 1000,
    })
    const result = await resolveSessionContext(db, requestWithCookie(cookie))
    expect(result.user).toBeUndefined()
    expect(result.dirty).toBe(true)
  })

  it('returns dirty=false for an anonymous request', async () => {
    const result = await resolveSessionContext(db, new Request('http://localhost/'))
    expect(result.dirty).toBe(false)
    expect(result.user).toBeUndefined()
  })
})
