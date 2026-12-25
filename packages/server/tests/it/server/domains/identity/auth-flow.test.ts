import { auditLog, setting } from '@kobato/db/sqlite/schema/config'
import { session as sessionTable } from '@kobato/db/sqlite/schema/session'
import { user as userTable } from '@kobato/db/sqlite/schema/user'
import { commitSession } from '@kobato/server/domains/identity/session-storage'
import { signUpInitialAdminWithSession } from '@kobato/server/domains/identity/setup'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { resetTaskQueues } from '@kobato/server/infra/task-queue-registry'
import { assertRecord } from '@kobato/server/tests/utils/assert'
import { drainRuntimeTasks } from '@kobato/server/tests/utils/drain-tasks'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { emptySession } from '@kobato/server/tests/utils/session'
import bcrypt from 'bcryptjs'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
  resetTaskQueues()
})

afterEach(async () => {
  await drainRuntimeTasks()
  resetTaskQueues()
})

function buildRequest(): Request {
  return new Request('http://localhost/admin/signin', { method: 'POST' })
}

const baseSeed = {
  title: 'My Blog',
  name: 'Admin',
  email: 'admin@example.com',
  password: 'CorrectHorse1',
}

async function settingRows() {
  return db.select().from(setting)
}

describe('services/auth/flow — signUpInitialAdminWithSession (install stage 1, real db)', () => {
  it('creates the admin row, seeds all settings, establishes the session, and redirects to /admin', async () => {
    const session = emptySession()
    const result = await signUpInitialAdminWithSession(db, {
      ...baseSeed,
      session,
      request: buildRequest(),
      clientAddress: '127.0.0.1',
    })

    expect(result.type).toBe('redirect')
    if (result.type !== 'redirect') {
      throw new Error('expected redirect')
    }
    expect(result.to).toBe('/admin')
    expect(await commitSession(db, session)).toMatch(/^__session=/)

    const users = await db.select().from(userTable)
    expect(users).toHaveLength(1)
    const admin = users[0]
    expect(admin).toMatchObject({ name: 'Admin', email: 'admin@example.com', role: 'admin' })
    expect(await bcrypt.compare('CorrectHorse1', admin.password)).toBe(true)

    const rows = await settingRows()
    const byScope = new Map(rows.map((row) => [row.scope, row]))

    const EXPECTED_SECTIONS = [
      'blog.general',
      'blog.assets',
      'blog.navigation',
      'blog.socials',
      'blog.content',
      'blog.sidebar',
      'blog.comments',
      'blog.seo',
      'blog.mail',
      'blog.cache',
      'blog.rateLimit',
      'blog.fonts',
      'blog.backup',
      'blog.limits',
    ]
    for (const scope of EXPECTED_SECTIONS) {
      expect(byScope.has(scope), `missing settings scope ${scope}`).toBe(true)
    }

    const general = assertRecord(byScope.get('blog.general')!.data)
    expect(general.title).toBe('My Blog')
    expect(general.locale).toBe('zh-CN')
    expect(general.author).toMatchObject({ name: 'Admin', email: 'admin@example.com' })

    const assets = assertRecord(byScope.get('blog.assets')!.data)
    expect(assets.asset).toEqual({ host: 'localhost', scheme: 'https' })

    expect(getBlogSettingsBundleSync()?.siteIdentity?.title).toBe('My Blog')

    const sessions = await db.select().from(sessionTable)
    expect(sessions).toHaveLength(1)
    expect(sessions[0].userId).toBe(admin.id)

    await drainRuntimeTasks()
    const logins = await db.select().from(auditLog).where(eq(auditLog.action, 'login'))
    expect(logins).toHaveLength(1)
    expect(logins[0].actorId).toBe(admin.id)
  })

  it('refuses a duplicate stage-1 install (no DB writes)', async () => {
    await db.insert(userTable).values({
      name: 'Existing',
      email: 'existing@example.com',
      password: 'hashed',
      role: 'admin',
    })

    const session = emptySession()
    const result = await signUpInitialAdminWithSession(db, {
      ...baseSeed,
      session,
      request: buildRequest(),
      clientAddress: '127.0.0.1',
    })

    expect(result.type).toBe('error')
    if (result.type === 'error') {
      expect(result.descriptor).toMatchObject({ messageKey: 'auth.setup.error.adminExists' })
    }
    expect(await db.select().from(userTable)).toHaveLength(1)
    expect(await settingRows()).toHaveLength(0)
  })

  it('rejects an invalid install seed without touching the db', async () => {
    const result = await signUpInitialAdminWithSession(db, {
      ...baseSeed,
      title: '',
      session: emptySession(),
      request: buildRequest(),
      clientAddress: '127.0.0.1',
    })

    expect(result.type).toBe('error')
    expect(await db.select().from(userTable)).toHaveLength(0)
    expect(await settingRows()).toHaveLength(0)
  })

  it('propagates the insert failure and rolls the seed back (concurrent install race)', async () => {
    await db.insert(userTable).values({
      name: 'Squatter',
      email: 'admin@example.com',
      password: 'hashed',
      role: 'visitor',
    })

    await expect(
      signUpInitialAdminWithSession(db, {
        ...baseSeed,
        session: emptySession(),
        request: buildRequest(),
        clientAddress: '127.0.0.1',
      }),
    ).rejects.toThrow()

    const users = await db.select().from(userTable)
    expect(users).toHaveLength(1)
    expect(users[0].role).toBe('visitor')
    expect(await settingRows()).toHaveLength(0)
  })
})
