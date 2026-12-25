import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { comment } from '@kobato/db/sqlite/schema/comment'
import { passkeyCredential } from '@kobato/db/sqlite/schema/passkey'
import { user, verification } from '@kobato/db/sqlite/schema/user'
import { requireEmailEnv } from '@kobato/server/infra/email/env'
import { requireBlogSettingsBundle } from '@kobato/server/infra/settings-holder'
import { createCaptureMailFixture } from '@kobato/server/tests/utils/capture-mail'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { getTestRuntime } from '@kobato/server/tests/utils/test-runtime'
import { eq } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'

const { setBlogSettingsBundleForTests } = await import('@kobato/server/tests/utils/blog-settings')
const { TEST_BLOG_SETTINGS_BUNDLE } = await import('@kobato/api/tests/utils/blog-settings')

const admin = await import('@kobato/server/domains/identity/users-admin')
const account = await import('@kobato/server/domains/identity/account')
const adminQuery = await import('@kobato/db/sqlite/operations/identity/user-admin')
const userOps = await import('@kobato/db/sqlite/operations/identity/user')

const db = getTestDb()
const mail = await createCaptureMailFixture()

beforeEach(async () => {
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  await clearAllTables(db)
  mail.useCapture()
})

afterEach(() => {
  mail.restore()
})

afterAll(async () => {
  await mail.close()
})

async function seedUser(overrides: Partial<typeof user.$inferInsert> = {}) {
  const rows = await db
    .insert(user)
    .values({
      name: 'Test User',
      email: `u${Math.random().toString(36).slice(2)}@example.com`,
      password: 'hashed',
      ...overrides,
    })
    .returning()
  return rows[0]
}

async function seedComment(userId: number, overrides: Partial<typeof comment.$inferInsert> = {}) {
  const rows = await db
    .insert(comment)
    .values({
      type: 'post',
      ownerId: 1,
      userId,
      body: 'hello',
      isPending: overrides.isPending ?? false,
      ...overrides,
    })
    .returning()
  return rows[0]
}

describe('users/repos/admin-query — countAdminUsers', () => {
  it('returns 0 on an empty table', async () => {
    expect(await adminQuery.countAdminUsers(db, {})).toBe(0)
  })

  it('counts only non-deleted rows by default', async () => {
    await seedUser({ name: 'A', email: 'a@example.com', role: 'admin' })
    await seedUser({ name: 'B', email: 'b@example.com', role: 'author', deletedAt: new Date() })

    expect(await adminQuery.countAdminUsers(db, {})).toBe(1)
  })

  it('counts all rows when includeDeleted is true', async () => {
    await seedUser({ name: 'A', email: 'a@example.com' })
    await seedUser({ name: 'B', email: 'b@example.com', deletedAt: new Date() })

    expect(await adminQuery.countAdminUsers(db, { includeDeleted: true })).toBe(2)
  })

  it('filters by role', async () => {
    await seedUser({ name: 'A', email: 'a@example.com', role: 'admin' })
    await seedUser({ name: 'B', email: 'b@example.com', role: 'author' })
    await seedUser({ name: 'C', email: 'c@example.com', role: 'visitor' })

    expect(await adminQuery.countAdminUsers(db, { role: 'admin' })).toBe(1)
    expect(await adminQuery.countAdminUsers(db, { role: 'author' })).toBe(1)
    expect(await adminQuery.countAdminUsers(db, { role: 'normal' })).toBe(2)
  })

  it('filters by q (name or email)', async () => {
    await seedUser({ name: 'Alice', email: 'alice@example.com' })
    await seedUser({ name: 'Bob', email: 'bob@example.com' })

    expect(await adminQuery.countAdminUsers(db, { q: 'ali' })).toBe(1)
  })
})

describe('users/repos/admin-query — listAdminUsers', () => {
  it('returns empty when no users', async () => {
    const rows = await adminQuery.listAdminUsers(db, 0, 10, {})
    expect(rows).toHaveLength(0)
  })

  it('aggregates comment counts and pending counts', async () => {
    const u = await seedUser({ name: 'Commenter', email: 'c@example.com' })
    await seedComment(u.id, { isPending: false })
    await seedComment(u.id, { isPending: true })
    await seedComment(u.id, { isPending: true, deletedAt: new Date() })

    const rows = await adminQuery.listAdminUsers(db, 0, 10, {})
    expect(rows).toHaveLength(1)
    expect(rows[0].commentCount).toBe(2)
    expect(rows[0].pendingCount).toBe(1)
  })

  it('orders by recent by default', async () => {
    const older = await seedUser({ name: 'Older', email: 'o@example.com', createdAt: new Date('2024-01-01T00:00:00Z') })
    const newer = await seedUser({ name: 'Newer', email: 'n@example.com', createdAt: new Date('2024-01-02T00:00:00Z') })

    const rows = await adminQuery.listAdminUsers(db, 0, 10, {})
    expect(rows[0].id).toBe(newer.id)
    expect(rows[1].id).toBe(older.id)
  })

  it('respects offset and limit', async () => {
    await seedUser({ name: 'A', email: 'a@example.com' })
    await seedUser({ name: 'B', email: 'b@example.com' })
    await seedUser({ name: 'C', email: 'c@example.com' })

    const rows = await adminQuery.listAdminUsers(db, 1, 1, {})
    expect(rows).toHaveLength(1)
  })

  it('orders by comment count when sortBy is commentCount', async () => {
    const busy = await seedUser({ name: 'Busy', email: 'busy@example.com' })
    const quiet = await seedUser({ name: 'Quiet', email: 'quiet@example.com' })
    await seedComment(busy.id)
    await seedComment(busy.id)
    await seedComment(quiet.id)

    const rows = await adminQuery.listAdminUsers(db, 0, 10, {}, 'commentCount')
    expect(rows[0].id).toBe(busy.id)
    expect(rows[0].commentCount).toBe(2)
    expect(rows[1].id).toBe(quiet.id)
  })

  it('aggregates comments only for the paginated users', async () => {
    const offPage = await seedUser({
      name: 'OffPage',
      email: 'off@example.com',
      createdAt: new Date('2024-01-01T00:00:00Z'),
    })
    const onPage = await seedUser({
      name: 'OnPage',
      email: 'on@example.com',
      createdAt: new Date('2024-01-02T00:00:00Z'),
    })
    await seedComment(offPage.id)
    await seedComment(offPage.id)
    const latest = await seedComment(onPage.id, { createdAt: new Date('2024-02-01T00:00:00Z') })

    const rows = await adminQuery.listAdminUsers(db, 0, 1, {})
    expect(rows).toHaveLength(1)
    expect(rows[0].id).toBe(onPage.id)
    expect(rows[0].commentCount).toBe(1)
    expect(rows[0].lastCommentAt?.getTime()).toBe(latest.createdAt.getTime())
  })
})

describe('users/repos/admin-query — findAdminUserById', () => {
  it('returns null for unknown id', async () => {
    expect(await adminQuery.findAdminUserById(db, 9999)).toBeNull()
  })

  it('returns aggregated row for a known id', async () => {
    const u = await seedUser({ name: 'Known', email: 'k@example.com' })

    const row = await adminQuery.findAdminUserById(db, u.id)
    expect(row).not.toBeNull()
    expect(row!.name).toBe('Known')
    expect(row!.commentCount).toBe(0)
  })
})

describe('users/services/admin — toAdminUserDto', () => {
  it('stringifies bigint id and dates', async () => {
    const u = await seedUser({ name: 'Dto', email: 'dto@example.com' })
    const row = await adminQuery.findAdminUserById(db, u.id)
    expect(row).not.toBeNull()

    const dto = admin.toAdminUserDto(row!)
    expect(dto.id).toBe(String(u.id))
    expect(typeof dto.createdAt).toBe('string')
    expect(dto.deletedAt).toBeNull()
  })
})

describe('users/services/admin — listUsersForAdmin', () => {
  it('returns total and hasMore', async () => {
    await seedUser({ name: 'A', email: 'a@example.com' })
    await seedUser({ name: 'B', email: 'b@example.com' })

    const result = await admin.listUsersForAdmin(db, 0, 1, {}, 'recent')
    expect(result.users).toHaveLength(1)
    expect(result.total).toBe(2)
    expect(result.hasMore).toBe(true)
  })
})

describe('infra/db/operations/user — softDeleteUserById / restoreUserById', () => {
  it('soft-deletes then restores a user', async () => {
    const u = await seedUser({ name: 'Del', email: 'd@example.com' })

    expect(userOps.softDeleteUserById(db, u.id)).toBe(true)
    const afterDelete = await db.select().from(user).where(eq(user.id, u.id)).limit(1)
    expect(afterDelete[0].deletedAt).not.toBeNull()

    expect(await userOps.restoreUserById(db, u.id)).toBe(true)
    const afterRestore = await db.select().from(user).where(eq(user.id, u.id)).limit(1)
    expect(afterRestore[0].deletedAt).toBeNull()
  })

  it('returns false when soft-deleting an already-deleted row', async () => {
    const u = await seedUser({ name: 'Del', email: 'd@example.com', deletedAt: new Date() })
    expect(userOps.softDeleteUserById(db, u.id)).toBe(false)
  })
})

describe('infra/db/operations/user — setUserMuted', () => {
  it('flips isMuted for non-admin users', async () => {
    const u = await seedUser({ name: 'M', email: 'm@example.com', role: 'visitor' })
    const r1 = await userOps.setUserMuted(db, u.id, true)
    expect(r1?.isMuted).toBe(true)

    const r2 = await userOps.setUserMuted(db, u.id, false)
    expect(r2?.isMuted).toBe(false)
  })

  it('returns null when targeting an admin (cannot mute admins)', async () => {
    const u = await seedUser({ name: 'M', email: 'm@example.com', role: 'admin' })
    const r = await userOps.setUserMuted(db, u.id, true)
    expect(r).toBeNull()
  })
})

describe('users/services/admin — muteUser', () => {
  it('throws NOT_FOUND for an unknown target', async () => {
    await expect(admin.muteUser(db, 9999, true)).rejects.toMatchObject({
      descriptor: { messageKey: 'users.error.muteTargetNotFound' },
    })
  })

  it('throws NOT_FOUND when targeting an admin (admins cannot be muted)', async () => {
    const u = await seedUser({ name: 'Admin', email: 'admin-mute@example.com', role: 'admin' })
    await expect(admin.muteUser(db, u.id, true)).rejects.toMatchObject({
      descriptor: { messageKey: 'users.error.muteTargetNotFound' },
    })
  })

  it('mutes a user and returns the aggregated admin DTO', async () => {
    const u = await seedUser({ name: 'M', email: 'mute@example.com', role: 'visitor' })

    const dto = await admin.muteUser(db, u.id, true)
    expect(dto.id).toBe(String(u.id))
    expect(dto.isMuted).toBe(true)
    expect(dto.name).toBe('M')

    const unmuted = await admin.muteUser(db, u.id, false)
    expect(unmuted.isMuted).toBe(false)
  })
})

describe('users/services/admin — updateUserRoleWithGuard', () => {
  it('throws FORBIDDEN when the actor modifies their own role', async () => {
    const u = await seedUser({ name: 'Self', email: 'self@example.com', role: 'admin' })
    await expect(admin.updateUserRoleWithGuard(db, u.id, 'author', { id: u.id, role: 'admin' })).rejects.toMatchObject({
      descriptor: { messageKey: 'users.error.cannotChangeOwnRole' },
    })
  })

  it('throws NOT_FOUND for unknown target', async () => {
    await expect(admin.updateUserRoleWithGuard(db, 9999, 'author', { id: 1, role: 'admin' })).rejects.toMatchObject({
      descriptor: { messageKey: 'users.error.notFound' },
    })
  })

  it('throws CONFLICT when demoting the only admin', async () => {
    const u = await seedUser({ name: 'Solo', email: 'solo@example.com', role: 'admin' })
    await expect(
      admin.updateUserRoleWithGuard(db, u.id, 'author', { id: 999999, role: 'admin' }),
    ).rejects.toMatchObject({
      descriptor: { messageKey: 'users.error.cannotDemoteSoleAdmin' },
    })
  })

  it('updates role when guard passes and reports the previous role', async () => {
    const a = await seedUser({ name: 'A', email: 'a@example.com', role: 'admin' })
    const b = await seedUser({ name: 'B', email: 'b@example.com', role: 'author' })
    const updated = await admin.updateUserRoleWithGuard(db, b.id, 'visitor', { id: a.id, role: 'admin' })
    expect(updated?.user.role).toBe('visitor')
    expect(updated?.previousRole).toBe('author')
  })

  it('leaves exactly one admin when the last two admins are demoted concurrently', async () => {
    const a = await seedUser({ name: 'A', email: 'race-a@example.com', role: 'admin' })
    const b = await seedUser({ name: 'B', email: 'race-b@example.com', role: 'admin' })

    const results = await Promise.allSettled([
      admin.updateUserRoleWithGuard(db, a.id, 'author', { id: b.id, role: 'admin' }),
      admin.updateUserRoleWithGuard(db, b.id, 'author', { id: a.id, role: 'admin' }),
    ])

    const fulfilled = results.filter((r) => r.status === 'fulfilled')
    const rejected = results.filter((r) => r.status === 'rejected')
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect(testFixture<{ descriptor?: { messageKey?: string } }>(rejected[0].reason).descriptor).toMatchObject({
      messageKey: 'users.error.cannotDemoteSoleAdmin',
    })
    const fetched = await db.select().from(user).where(eq(user.role, 'admin'))
    const adminRows = fetched.filter((u) => u.deletedAt === null)
    expect(adminRows).toHaveLength(1)
  })
})

describe('users/services/admin — softDeleteUserWithGuard', () => {
  it('throws FORBIDDEN when actor deletes self', async () => {
    const u = await seedUser({ name: 'Self', email: 's@example.com' })
    await expect(admin.softDeleteUserWithGuard(db, u.id, { id: u.id, role: 'admin' })).rejects.toMatchObject({
      descriptor: { messageKey: 'users.error.cannotDeleteSelf' },
    })
  })

  it('throws CONFLICT when deleting the only admin', async () => {
    const u = await seedUser({ name: 'Solo', email: 'solo@example.com', role: 'admin' })
    await expect(admin.softDeleteUserWithGuard(db, u.id, { id: 999999, role: 'admin' })).rejects.toMatchObject({
      descriptor: { messageKey: 'users.error.cannotDeleteSoleAdmin' },
    })
  })

  it('deletes a user and returns previousRole', async () => {
    const a = await seedUser({ name: 'A', email: 'a@example.com', role: 'admin' })
    const b = await seedUser({ name: 'B', email: 'b@example.com', role: 'author' })
    const result = await admin.softDeleteUserWithGuard(db, b.id, { id: a.id, role: 'admin' })
    expect(result.previousRole).toBe('author')
  })

  it('leaves exactly one admin when the last two admins are deleted concurrently', async () => {
    const a = await seedUser({ name: 'A', email: 'race-a@example.com', role: 'admin' })
    const b = await seedUser({ name: 'B', email: 'race-b@example.com', role: 'admin' })

    const results = await Promise.allSettled([
      admin.softDeleteUserWithGuard(db, a.id, { id: b.id, role: 'admin' }),
      admin.softDeleteUserWithGuard(db, b.id, { id: a.id, role: 'admin' }),
    ])

    const fulfilled = results.filter((r) => r.status === 'fulfilled')
    const rejected = results.filter((r) => r.status === 'rejected')
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect(testFixture<{ descriptor?: { messageKey?: string } }>(rejected[0].reason).descriptor).toMatchObject({
      messageKey: 'users.error.cannotDeleteSoleAdmin',
    })
    const fetched = await db.select().from(user).where(eq(user.role, 'admin'))
    const adminRows = fetched.filter((u) => u.deletedAt === null)
    expect(adminRows).toHaveLength(1)
  })
})

describe('users/services/admin — updateUser', () => {
  it('persists the patch and returns the updated row', async () => {
    const u = await seedUser({ name: 'Orig', email: 'upd@example.com', link: 'https://old.example.com' })
    const updated = await admin.updateUser(db, u.id, { name: 'New', link: null })
    expect(updated.name).toBe('New')
    expect(updated.link).toBeNull()
  })

  it('leaves absent fields untouched', async () => {
    const u = await seedUser({ name: 'Orig', email: 'keep@example.com' })
    const updated = await admin.updateUser(db, u.id, { name: 'New' })
    expect(updated.email).toBe('keep@example.com')
  })

  it('throws NOT_FOUND for an unknown target', async () => {
    await expect(admin.updateUser(db, 9999, { name: 'New' })).rejects.toMatchObject({
      descriptor: { messageKey: 'users.error.notFound' },
    })
  })
})

describe('users/services/admin — restoreUser', () => {
  it('clears deletedAt on a soft-deleted user', async () => {
    const u = await seedUser({ name: 'Del', email: 'restore@example.com', deletedAt: new Date() })
    await admin.restoreUser(db, u.id)
    const rows = await db.select({ deletedAt: user.deletedAt }).from(user).where(eq(user.id, u.id))
    expect(rows[0].deletedAt).toBeNull()
  })

  it('throws NOT_FOUND for an unknown target', async () => {
    await expect(admin.restoreUser(db, 9999)).rejects.toMatchObject({
      descriptor: { messageKey: 'users.error.notFound' },
    })
  })
})

describe('user — findFirstAdminUser', () => {
  it('returns the first non-deleted admin row', async () => {
    const { findFirstAdminUser } = await import('@kobato/db/sqlite/operations/identity/user')
    await seedUser({ name: 'V', email: 'visitor-admin-query@example.com', role: 'visitor' })
    const a = await seedUser({ name: 'Admin', email: 'first-admin@example.com', role: 'admin' })
    await expect(findFirstAdminUser(db)).resolves.toMatchObject({ id: a.id, role: 'admin' })
  })

  it('returns null when no admin exists', async () => {
    const { findFirstAdminUser } = await import('@kobato/db/sqlite/operations/identity/user')
    await seedUser({ name: 'V', email: 'visitor-only@example.com', role: 'visitor' })
    expect(await findFirstAdminUser(db)).toBeNull()
  })
})

describe('users/services/admin — inviteAuthorWithRollback', () => {
  it('creates the author and sends the invite on the happy path', async () => {
    const result = await admin.inviteAuthorWithRollback(
      db,
      'Jane',
      'jane@example.com',
      'https://blog.example.com',
      'Admin',
      requireEmailEnv(requireBlogSettingsBundle(), getTestRuntime().mail.resolveTransport),
    )
    expect(result.success).toBe(true)
    const awaited1 = await mail.nextMessage()
    expect(awaited1.to).toContain('jane@example.com')

    const rows = await db.select().from(user).where(eq(user.email, 'jane@example.com'))
    expect(rows).toHaveLength(1)
    expect(rows[0].role).toBe('author')
  })

  it('throws CONFLICT when email already registered', async () => {
    await seedUser({ name: 'Existing', email: 'dup@example.com' })
    await expect(
      admin.inviteAuthorWithRollback(
        db,
        'Jane',
        'dup@example.com',
        'https://blog.example.com',
        'Admin',
        requireEmailEnv(requireBlogSettingsBundle(), getTestRuntime().mail.resolveTransport),
      ),
    ).rejects.toMatchObject({ descriptor: { messageKey: 'users.error.emailTaken' } })
  })

  it('soft-deletes the author when email send fails', async () => {
    mail.useDeadTransport()

    await expect(
      admin.inviteAuthorWithRollback(
        db,
        'Jane',
        'jane@example.com',
        'https://blog.example.com',
        'Admin',
        requireEmailEnv(requireBlogSettingsBundle(), getTestRuntime().mail.resolveTransport),
      ),
    ).rejects.toMatchObject({ descriptor: { messageKey: 'users.error.mailFailedRolledBack' } })

    const rows = await db.select().from(user).where(eq(user.email, 'jane@example.com'))
    expect(rows).toHaveLength(1)
    expect(rows[0].deletedAt).not.toBeNull()
  })
})

describe('users/services/admin — sendPasswordResetToUser', () => {
  it('throws NOT_FOUND when the user does not exist', async () => {
    await expect(
      admin.sendPasswordResetToUser(
        db,
        'nobody@example.com',
        'https://blog.example.com',
        requireEmailEnv(requireBlogSettingsBundle(), getTestRuntime().mail.resolveTransport),
        getTestRuntime().rateLimits,
      ),
    ).rejects.toMatchObject({ descriptor: { messageKey: 'users.error.notFound' } })
  })

  it('throws NOT_FOUND when the user is soft-deleted', async () => {
    await seedUser({ name: 'Del', email: 'del@example.com', deletedAt: new Date() })
    await expect(
      admin.sendPasswordResetToUser(
        db,
        'del@example.com',
        'https://blog.example.com',
        requireEmailEnv(requireBlogSettingsBundle(), getTestRuntime().mail.resolveTransport),
        getTestRuntime().rateLimits,
      ),
    ).rejects.toMatchObject({ descriptor: { messageKey: 'users.error.notFound' } })
  })

  it('issues a reset token and sends the email', async () => {
    await seedUser({ name: 'Reset', email: 'reset@example.com', password: 'hashed' })

    const result = await admin.sendPasswordResetToUser(
      db,
      'reset@example.com',
      'https://blog.example.com',
      requireEmailEnv(requireBlogSettingsBundle(), getTestRuntime().mail.resolveTransport),
      getTestRuntime().rateLimits,
    )
    expect(result.userId).toBeDefined()
    const awaited2 = await mail.nextMessage()
    expect(awaited2.to).toContain('reset@example.com')
  })
})

describe('infra/db/operations/user — updateUserById', () => {
  it('applies only provided fields', async () => {
    const u = await seedUser({ name: 'Orig', email: 'orig@example.com', link: 'https://old.example.com' })
    const updated = await userOps.updateUserById(db, u.id, { name: 'New' })
    expect(updated?.name).toBe('New')
    expect(updated?.link).toBe('https://old.example.com')
  })

  it('clears badgeTextColor when null is passed', async () => {
    const u = await seedUser({
      name: 'Badge',
      email: 'b@example.com',
      badgeTextColor: '#fff',
    })
    const updated = await userOps.updateUserById(db, u.id, { badgeTextColor: null })
    expect(updated?.badgeTextColor).toBeNull()
  })
})

describe('users/services/account — updateAccountProfile', () => {
  it('throws NOT_FOUND when user does not exist', async () => {
    await expect(account.updateAccountProfile(db, { id: 9999, role: 'admin' }, {})).rejects.toMatchObject({
      descriptor: { messageKey: 'account.error.userNotFound' },
    })
  })

  it('throws NOT_FOUND when user is soft-deleted', async () => {
    const u = await seedUser({ name: 'Del', email: 'd@example.com', deletedAt: new Date() })
    await expect(account.updateAccountProfile(db, { id: u.id, role: 'admin' }, {})).rejects.toMatchObject({
      descriptor: { messageKey: 'account.error.userNotFound' },
    })
  })

  it('updates name and link', async () => {
    const u = await seedUser({ name: 'Orig', email: 'orig@example.com' })
    const updated = await account.updateAccountProfile(
      db,
      { id: u.id, role: 'admin' },
      { name: 'New', link: 'https://new.example.com' },
    )
    expect(updated?.name).toBe('New')
    expect(updated?.link).toBe('https://new.example.com')
  })

  it('allows admins to set badge fields', async () => {
    const u = await seedUser({ name: 'Orig', email: 'orig@example.com' })
    const updated = await account.updateAccountProfile(
      db,
      { id: u.id, role: 'admin' },
      { badgeName: 'MOD', badgeColor: '#000' },
    )
    expect(updated?.badgeName).toBe('MOD')
    expect(updated?.badgeColor).toBe('#000')
  })

  it('ignores badge fields for visitors', async () => {
    const u = await seedUser({ name: 'Orig', email: 'orig@example.com', badgeName: 'OLD' })
    const updated = await account.updateAccountProfile(
      db,
      { id: u.id, role: 'visitor' },
      { name: 'NewName', badgeName: 'NEW' },
    )
    expect(updated?.name).toBe('NewName')
    expect(updated?.badgeName).toBe('OLD')
  })

  it('passes through receiveEmail toggle', async () => {
    const u = await seedUser({ name: 'Orig', email: 'orig@example.com', receiveEmail: true })
    const updated = await account.updateAccountProfile(db, { id: u.id, role: 'admin' }, { receiveEmail: false })
    expect(updated?.receiveEmail).toBe(false)
  })
})

describe('users/services/account — updateAccountPassword', () => {
  it('throws NOT_FOUND when user does not exist', async () => {
    await expect(account.updateAccountPassword(db, { id: 9999, role: 'visitor' }, 'old', 'new')).rejects.toMatchObject({
      descriptor: { messageKey: 'account.error.userNotFound' },
    })
  })

  it('throws FORBIDDEN when old password is wrong', async () => {
    const bcrypt = await import('bcryptjs')
    const hashed = await bcrypt.hash('correct', 4)
    const u = await seedUser({ name: 'P', email: 'p@example.com', password: hashed })

    await expect(
      account.updateAccountPassword(db, { id: u.id, role: 'visitor' }, 'wrong', 'new'),
    ).rejects.toMatchObject({
      descriptor: { messageKey: 'account.error.passwordWrong' },
    })
  })

  it('updates password when old password matches', async () => {
    const bcrypt = await import('bcryptjs')
    const hashed = await bcrypt.hash('correct', 4)
    const u = await seedUser({ name: 'P', email: 'p@example.com', password: hashed })

    await account.updateAccountPassword(db, { id: u.id, role: 'visitor' }, 'correct', 'newpass')

    const rows = await db.select({ password: user.password }).from(user).where(eq(user.id, u.id))
    expect(rows[0].password).not.toBe(hashed)
  })

  it('revokes outstanding credential-bypass tokens on a successful change', async () => {
    const bcrypt = await import('bcryptjs')
    const { issueResetToken, issueSignInLinkToken, issueOtpToken, peekToken } =
      await import('@kobato/server/domains/identity/verification-tokens')
    const hashed = await bcrypt.hash('correct', 4)
    const u = await seedUser({ name: 'P', email: 'p2@example.com', password: hashed })
    const { token } = issueResetToken(db, u.id)
    const { token: magicToken } = issueSignInLinkToken(db, u.id)
    await issueOtpToken(db, u.id)
    expect(await peekToken(db, token, 'password-reset')).not.toBeNull()
    expect(await peekToken(db, magicToken, 'signin-link')).not.toBeNull()

    await account.updateAccountPassword(db, { id: u.id, role: 'visitor' }, 'correct', 'newpass')

    expect(await peekToken(db, token, 'password-reset')).toBeNull()
    expect(await peekToken(db, magicToken, 'signin-link')).toBeNull()
    expect(await db.select().from(verification).where(eq(verification.purpose, 'signin-otp'))).toHaveLength(0)
  })

  it('evicts registered passkeys and returns the account to password signin', async () => {
    const bcrypt = await import('bcryptjs')
    const hashed = await bcrypt.hash('correct', 4)
    const u = await seedUser({ name: 'P', email: 'pk@example.com', password: hashed, loginMethod: 'passkey' })
    await db.insert(passkeyCredential).values({
      userId: u.id,
      credentialId: 'cred-password-change',
      publicKey: Buffer.from([1, 2, 3]),
      counter: 0,
      transports: [],
    })
    const other = await seedUser({ name: 'O', email: 'other-pk@example.com', password: hashed, loginMethod: 'passkey' })
    await db.insert(passkeyCredential).values({
      userId: other.id,
      credentialId: 'cred-other',
      publicKey: Buffer.from([4, 5, 6]),
      counter: 0,
      transports: [],
    })

    await account.updateAccountPassword(db, { id: u.id, role: 'visitor' }, 'correct', 'newpass')

    expect(await db.select().from(passkeyCredential).where(eq(passkeyCredential.userId, u.id))).toHaveLength(0)
    const rows = await db.select({ loginMethod: user.loginMethod }).from(user).where(eq(user.id, u.id))
    expect(rows[0].loginMethod).toBe('password')

    expect(await db.select().from(passkeyCredential).where(eq(passkeyCredential.userId, other.id))).toHaveLength(1)
    const otherRows = await db.select({ loginMethod: user.loginMethod }).from(user).where(eq(user.id, other.id))
    expect(otherRows[0].loginMethod).toBe('passkey')
  })
})
