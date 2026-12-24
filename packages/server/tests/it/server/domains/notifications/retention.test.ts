import type { Role } from '@kobato/api/floor/auth/roles'

import {
  NOTIFICATION_RETENTION_DAYS,
  pruneNotifications,
  markNotificationsRead as markRead,
} from '@kobato/db/sqlite/operations/engagement/notification'
import { notification, notificationRecipient } from '@kobato/db/sqlite/schema/notification'
import { user } from '@kobato/db/sqlite/schema/user'
import { recallMessage, sendBroadcast, sendDirectMessage } from '@kobato/server/domains/notifications/service'
import { runDbMaintenance } from '@kobato/server/infra/db/maintenance'
import { __clearLogCaptureForTests, __logCaptureForTests } from '@kobato/server/infra/logger'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { assertArray, assertRecord } from '@kobato/server/tests/utils/assert'
import { clearAllTables, getTestDatabaseHandle, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { count, eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

const NOW = new Date('2026-11-07T00:00:00.000Z')
const DAY_MS = 86_400_000
const OLD_DAYS = NOTIFICATION_RETENTION_DAYS + 20
const INSIDE_DAYS = NOTIFICATION_RETENTION_DAYS - 80

let seq = 0
async function seedUser(role: Role, name: string): Promise<number> {
  seq += 1
  const rows = await db
    .insert(user)
    .values({ name, email: `${name}-${seq}@example.com`, password: 'hashed', role })
    .returning({ id: user.id })
  return rows[0]!.id
}

function backdateMessage(id: number, days: number): void {
  db.update(notification)
    .set({ createdAt: new Date(NOW.getTime() - days * DAY_MS) })
    .where(eq(notification.id, id))
    .run()
}

function dropRecipients(notificationId: number): void {
  db.delete(notificationRecipient).where(eq(notificationRecipient.notificationId, notificationId)).run()
}

function messageExists(id: number): boolean {
  return db.select({ id: notification.id }).from(notification).where(eq(notification.id, id)).all().length > 0
}

function recipientRows(notificationId: number) {
  return db
    .select({ userId: notificationRecipient.userId, readAt: notificationRecipient.readAt })
    .from(notificationRecipient)
    .where(eq(notificationRecipient.notificationId, notificationId))
    .all()
}

function recipientTableCount(): number {
  return db.select({ value: count() }).from(notificationRecipient).all()[0]!.value
}

function messageTableCount(): number {
  return db.select({ value: count() }).from(notification).all()[0]!.value
}

beforeEach(async () => {
  await clearAllTables(db)
  __clearLogCaptureForTests()
})

describe('notifications / retention prune', () => {
  it('never prunes unread rows, however old the message', async () => {
    const adminId = await seedUser('admin', 'admin')
    const visitorId = await seedUser('visitor', 'visitor')
    const row = sendDirectMessage(
      db,
      adminId,
      visitorId,
      { title: '旧消息', body: '没人读过' },
      getBlogSettingsBundleSync(),
    )
    backdateMessage(row.id, 400)

    expect(pruneNotifications(db, NOW)).toEqual({ recipientsPruned: 0, notificationsPruned: 0 })
    expect(messageExists(row.id)).toBe(true)
    expect(recipientRows(row.id)).toEqual([{ userId: visitorId, readAt: null }])
  })

  it('prunes read rows past the message window and keeps read rows inside it', async () => {
    const adminId = await seedUser('admin', 'admin')
    const visitorId = await seedUser('visitor', 'visitor')
    const aged = sendDirectMessage(
      db,
      adminId,
      visitorId,
      { title: '旧消息', body: '已读' },
      getBlogSettingsBundleSync(),
    )
    const fresh = sendDirectMessage(
      db,
      adminId,
      visitorId,
      { title: '新消息', body: '已读' },
      getBlogSettingsBundleSync(),
    )
    backdateMessage(aged.id, OLD_DAYS)
    backdateMessage(fresh.id, INSIDE_DAYS)
    markRead(db, visitorId)

    expect(pruneNotifications(db, NOW)).toEqual({ recipientsPruned: 1, notificationsPruned: 1 })
    expect(messageExists(aged.id)).toBe(false)
    expect(messageExists(fresh.id)).toBe(true)
    const rows = assertArray(recipientRows(fresh.id))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ userId: visitorId })
    expect(assertRecord(rows[0]).readAt).toBeInstanceOf(Date)
  })

  it('prunes a message read after the window elapsed (age keys on the message)', async () => {
    const adminId = await seedUser('admin', 'admin')
    const visitorId = await seedUser('visitor', 'visitor')
    const row = sendDirectMessage(
      db,
      adminId,
      visitorId,
      { title: '旧消息', body: '很久之后才读' },
      getBlogSettingsBundleSync(),
    )
    backdateMessage(row.id, OLD_DAYS + 60)
    markRead(db, visitorId, [row.id])

    expect(pruneNotifications(db, NOW)).toEqual({ recipientsPruned: 1, notificationsPruned: 1 })
    expect(messageExists(row.id)).toBe(false)
  })

  it('reclaims a recalled message with no recipient rows, regardless of age', async () => {
    const adminId = await seedUser('admin', 'admin')
    await seedUser('visitor', 'visitor')
    const row = sendBroadcast(db, adminId, { title: '已撤回', body: '无人可见', replyable: false })
    recallMessage(db, row.id)
    dropRecipients(row.id)

    expect(pruneNotifications(db, NOW)).toEqual({ recipientsPruned: 0, notificationsPruned: 1 })
    expect(messageExists(row.id)).toBe(false)
  })

  it('reclaims an aged message with no recipient rows', async () => {
    const adminId = await seedUser('admin', 'admin')
    const visitorId = await seedUser('visitor', 'visitor')
    const row = sendDirectMessage(
      db,
      adminId,
      visitorId,
      { title: '旧消息', body: '收件人没了' },
      getBlogSettingsBundleSync(),
    )
    backdateMessage(row.id, OLD_DAYS)
    dropRecipients(row.id)

    expect(pruneNotifications(db, NOW)).toEqual({ recipientsPruned: 0, notificationsPruned: 1 })
    expect(messageExists(row.id)).toBe(false)
  })

  it('keeps a root that still has any recipient row', async () => {
    const adminId = await seedUser('admin', 'admin')
    const visitorId = await seedUser('visitor', 'visitor')
    const row = sendBroadcast(db, adminId, { title: '公告', body: '一半已读', replyable: false })
    backdateMessage(row.id, OLD_DAYS)

    expect(pruneNotifications(db, NOW)).toEqual({ recipientsPruned: 1, notificationsPruned: 0 })
    expect(messageExists(row.id)).toBe(true)
    expect(recipientRows(row.id)).toEqual([{ userId: visitorId, readAt: null }])
  })

  it('reports counts that match the actual deletions', async () => {
    const adminId = await seedUser('admin', 'admin')
    const visitorId = await seedUser('visitor', 'visitor')
    const agedRead = sendDirectMessage(db, adminId, visitorId, { title: 'a', body: 'b' }, getBlogSettingsBundleSync())
    const agedUnread = sendDirectMessage(db, adminId, visitorId, { title: 'c', body: 'd' }, getBlogSettingsBundleSync())
    const broadcast = sendBroadcast(db, adminId, { title: 'e', body: 'f', replyable: false })
    backdateMessage(agedRead.id, OLD_DAYS)
    backdateMessage(agedUnread.id, OLD_DAYS)
    backdateMessage(broadcast.id, OLD_DAYS)
    markRead(db, visitorId, [agedRead.id])

    const recipientsBefore = recipientTableCount()
    const messagesBefore = messageTableCount()
    const counts = pruneNotifications(db, NOW)

    expect(counts).toEqual({ recipientsPruned: 2, notificationsPruned: 1 })
    expect(recipientTableCount()).toBe(recipientsBefore - counts.recipientsPruned)
    expect(messageTableCount()).toBe(messagesBefore - counts.notificationsPruned)
  })

  it('is idempotent across two consecutive runs', async () => {
    const adminId = await seedUser('admin', 'admin')
    const visitorId = await seedUser('visitor', 'visitor')
    const row = sendDirectMessage(db, adminId, visitorId, { title: 'a', body: 'b' }, getBlogSettingsBundleSync())
    backdateMessage(row.id, OLD_DAYS)
    markRead(db, visitorId, [row.id])

    expect(pruneNotifications(db, NOW)).toEqual({ recipientsPruned: 1, notificationsPruned: 1 })
    expect(pruneNotifications(db, NOW)).toEqual({ recipientsPruned: 0, notificationsPruned: 0 })
  })

  it('carries both counts on the existing maintenance info line', async () => {
    const adminId = await seedUser('admin', 'admin')
    const visitorId = await seedUser('visitor', 'visitor')
    const row = sendDirectMessage(db, adminId, visitorId, { title: 'a', body: 'b' }, getBlogSettingsBundleSync())
    backdateMessage(row.id, OLD_DAYS)
    markRead(db, visitorId, [row.id])

    runDbMaintenance(getTestDatabaseHandle())

    expect(messageExists(row.id)).toBe(false)
    const entry = __logCaptureForTests().find((entry) => entry.msg === 'database maintenance completed')
    expect(entry).toBeDefined()
    expect(entry!.level).toBe('info')
    expect(entry!.ctx).toMatchObject({ notificationRecipientsPruned: 1, notificationsPruned: 1 })
  })
})
