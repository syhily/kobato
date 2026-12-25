import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { auditLog } from '@kobato/db/sqlite/schema/config'
import { user } from '@kobato/db/sqlite/schema/user'
import { notifyAdmins } from '@kobato/server/domains/notifications/service'
import { clearRateLimits } from '@kobato/server/infra/rate-limit'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { assertRecord } from '@kobato/server/tests/utils/assert'
import { drainRuntimeTasks } from '@kobato/server/tests/utils/drain-tasks'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeAuthedCtx, makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { callRpc } from '@kobato/server/tests/utils/rpc-call'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

let seq = 0
async function seedUser(role: 'admin' | 'visitor', name: string): Promise<number> {
  seq += 1
  const rows = await db
    .insert(user)
    .values({ name, email: `${name}-${seq}@example.com`, password: 'hashed', role })
    .returning({ id: user.id })
  return rows[0].id
}

beforeEach(async () => {
  await drainRuntimeTasks()
  await clearAllTables(db)
  clearRateLimits()
})

async function callJson(
  path: string,
  input: unknown,
  ctx: Parameters<typeof callRpc>[2],
): Promise<{ status: number; json: Record<string, unknown> }> {
  const res = await callRpc(path, input, ctx)
  return { status: res.status, json: assertRecord(await res.json()) }
}

type TestCtx = Parameters<typeof callRpc>[2]

async function openDirectThread(adminCtx: TestCtx, visitorCtx: TestCtx, visitorId: number): Promise<string> {
  await callJson('/admin/notifications/sendDirect', { userId: String(visitorId), title: 'Hi', body: 'hello' }, adminCtx)
  const inbox = await callJson('/account/notifications/list', { tab: 'direct', limit: 20 }, visitorCtx)
  return testFixture<{ items: Array<{ threadId: string }> }>(inbox.json.json).items[0].threadId
}

describe('integration / notifications controller', () => {
  it('requires auth for the inbox procedures', async () => {
    const res = await callRpc('/account/notifications/list', { tab: 'all', limit: 20 }, makePublicCtx({ db }))
    expect(res.status).toBe(401)
  })

  it('sendDirect delivers to the recipient inbox and the reply flows back', async () => {
    const adminId = await seedUser('admin', 'admin')
    const visitorId = await seedUser('visitor', 'visitor')
    const adminCtx = makeAuthedCtx({ userId: String(adminId), role: 'admin', db })
    const visitorCtx = makeAuthedCtx({ userId: String(visitorId), role: 'visitor', db })

    const sent = await callJson(
      '/admin/notifications/sendDirect',
      { userId: String(visitorId), title: 'Hi', body: 'hello' },
      adminCtx,
    )
    expect(sent.status).toBe(200)

    const inbox = await callJson('/account/notifications/list', { tab: 'direct', limit: 20 }, visitorCtx)
    const items = testFixture<{ items: Array<{ title: string; threadId: string }> }>(inbox.json.json).items
    expect(items).toHaveLength(1)
    expect(items[0].title).toBe('Hi')

    const unread = await callJson('/account/notifications/unreadCount', {}, visitorCtx)
    expect(testFixture<{ count: number }>(unread.json.json).count).toBe(1)

    const reply = await callJson(
      '/account/notifications/reply',
      { threadId: items[0].threadId, body: '你好' },
      visitorCtx,
    )
    expect(reply.status).toBe(200)
    expect(testFixture<{ threadId: string }>(reply.json.json).threadId).toBe(items[0].threadId)

    const adminInbox = await callJson('/account/notifications/list', { tab: 'direct', limit: 20 }, adminCtx)
    expect(testFixture<{ items: unknown[] }>(adminInbox.json.json).items).toHaveLength(1)
  })

  it('throttles the 11th reply from the same user in a minute', async () => {
    const adminId = await seedUser('admin', 'admin')
    const visitorId = await seedUser('visitor', 'visitor')
    const adminCtx = makeAuthedCtx({ userId: String(adminId), role: 'admin', db })
    const visitorCtx = makeAuthedCtx({ userId: String(visitorId), role: 'visitor', db })
    const threadId = await openDirectThread(adminCtx, visitorCtx, visitorId)

    for (let i = 0; i < 10; i += 1) {
      const reply = await callJson('/account/notifications/reply', { threadId, body: `第 ${i + 1} 条` }, visitorCtx)
      expect(reply.status).toBe(200)
    }

    const throttled = await callRpc('/account/notifications/reply', { threadId, body: '超了' }, visitorCtx)
    expect(throttled.status).toBe(429)
  })

  it('keeps the reply bucket per user', async () => {
    const adminId = await seedUser('admin', 'admin')
    const fastId = await seedUser('visitor', 'fast')
    const quietId = await seedUser('visitor', 'quiet')
    const adminCtx = makeAuthedCtx({ userId: String(adminId), role: 'admin', db })
    const fastCtx = makeAuthedCtx({ userId: String(fastId), role: 'visitor', db })
    const quietCtx = makeAuthedCtx({ userId: String(quietId), role: 'visitor', db })
    const fastThread = await openDirectThread(adminCtx, fastCtx, fastId)
    const quietThread = await openDirectThread(adminCtx, quietCtx, quietId)

    for (let i = 0; i < 10; i += 1) {
      await callJson('/account/notifications/reply', { threadId: fastThread, body: `第 ${i + 1} 条` }, fastCtx)
    }
    const throttled = await callRpc('/account/notifications/reply', { threadId: fastThread, body: '超了' }, fastCtx)
    expect(throttled.status).toBe(429)

    const quiet = await callJson('/account/notifications/reply', { threadId: quietThread, body: '你好' }, quietCtx)
    expect(quiet.status).toBe(200)
  })

  it('exempts admins from the reply throttle', async () => {
    const adminId = await seedUser('admin', 'admin')
    const visitorId = await seedUser('visitor', 'visitor')
    const adminCtx = makeAuthedCtx({ userId: String(adminId), role: 'admin', db })
    const visitorCtx = makeAuthedCtx({ userId: String(visitorId), role: 'visitor', db })
    const threadId = await openDirectThread(adminCtx, visitorCtx, visitorId)

    for (let i = 0; i < 11; i += 1) {
      const reply = await callJson('/account/notifications/reply', { threadId, body: `第 ${i + 1} 条` }, adminCtx)
      expect(reply.status).toBe(200)
    }
  })

  it('sendBroadcast is admin-only', async () => {
    const visitorId = await seedUser('visitor', 'visitor')
    const res = await callRpc(
      '/admin/notifications/sendBroadcast',
      { title: 't', body: 'b', replyable: false },
      makeAuthedCtx({ userId: String(visitorId), role: 'visitor', db }),
    )
    expect(res.status).toBe(403)
  })

  it('markRead without ids clears the whole badge', async () => {
    const adminId = await seedUser('admin', 'admin')
    const visitorId = await seedUser('visitor', 'visitor')
    const adminCtx = makeAuthedCtx({ userId: String(adminId), role: 'admin', db })
    const visitorCtx = makeAuthedCtx({ userId: String(visitorId), role: 'visitor', db })

    await callJson('/admin/notifications/sendBroadcast', { title: 'a', body: 'b', replyable: false }, adminCtx)
    await callJson('/admin/notifications/sendBroadcast', { title: 'c', body: 'd', replyable: false }, adminCtx)

    const cleared = await callJson('/account/notifications/markRead', {}, visitorCtx)
    expect(cleared.status).toBe(200)
    expect(testFixture<{ count: number }>(cleared.json.json).count).toBe(0)
  })

  it('markUnread returns a message to the unread pile', async () => {
    const adminId = await seedUser('admin', 'admin')
    const visitorId = await seedUser('visitor', 'visitor')
    const adminCtx = makeAuthedCtx({ userId: String(adminId), role: 'admin', db })
    const visitorCtx = makeAuthedCtx({ userId: String(visitorId), role: 'visitor', db })

    await callJson('/admin/notifications/sendBroadcast', { title: 'a', body: 'b', replyable: false }, adminCtx)
    const inbox = await callJson('/account/notifications/list', { tab: 'all', limit: 20 }, visitorCtx)
    const item = testFixture<{ items: Array<{ id: string }> }>(inbox.json.json).items[0]

    await callJson('/account/notifications/markRead', {}, visitorCtx)
    const restored = await callJson('/account/notifications/markUnread', { ids: [item.id] }, visitorCtx)
    expect(restored.status).toBe(200)
    expect(testFixture<{ count: number }>(restored.json.json).count).toBe(1)

    const unread = await callJson('/account/notifications/unreadCount', {}, visitorCtx)
    expect(testFixture<{ count: number }>(unread.json.json).count).toBe(1)
  })

  it('forks a broadcast reply into a private thread visible to both sides', async () => {
    const adminId = await seedUser('admin', 'admin')
    const visitorId = await seedUser('visitor', 'visitor')
    const adminCtx = makeAuthedCtx({ userId: String(adminId), role: 'admin', db })
    const visitorCtx = makeAuthedCtx({ userId: String(visitorId), role: 'visitor', db })

    await callJson('/admin/notifications/sendBroadcast', { title: '公告', body: '欢迎反馈', replyable: true }, adminCtx)
    const broadcastInbox = await callJson('/account/notifications/list', { tab: 'announce', limit: 20 }, visitorCtx)
    const broadcast = testFixture<{ items: Array<{ threadId: string }> }>(broadcastInbox.json.json).items[0]

    const reply = await callJson(
      '/account/notifications/reply',
      { threadId: broadcast.threadId, body: '赞' },
      visitorCtx,
    )
    expect(reply.status).toBe(200)
    const replyThreadId = testFixture<{ threadId: string }>(reply.json.json).threadId
    expect(replyThreadId).not.toBe(broadcast.threadId)

    const visitorDirect = await callJson('/account/notifications/list', { tab: 'direct', limit: 20 }, visitorCtx)
    const fork = testFixture<{ items: Array<{ threadId: string; read: boolean }> }>(visitorDirect.json.json).items[0]
    expect(fork.threadId).not.toBe(broadcast.threadId)
    expect(replyThreadId).toBe(fork.threadId)
    expect(fork.read).toBe(true)

    const adminDirect = await callJson('/account/notifications/list', { tab: 'direct', limit: 20 }, adminCtx)
    expect(testFixture<{ items: unknown[] }>(adminDirect.json.json).items).toHaveLength(1)
  })

  it('recalls a broadcast end to end and audits it exactly once', async () => {
    const adminId = await seedUser('admin', 'admin')
    const visitorId = await seedUser('visitor', 'visitor')
    const adminCtx = makeAuthedCtx({ userId: String(adminId), role: 'admin', db })
    const visitorCtx = makeAuthedCtx({ userId: String(visitorId), role: 'visitor', db })

    await callJson('/admin/notifications/sendBroadcast', { title: '发早了', body: 'b', replyable: true }, adminCtx)

    const inbox = await callJson('/account/notifications/list', { tab: 'announce', limit: 20 }, visitorCtx)
    const item = testFixture<{ items: Array<{ id: string; threadId: string }> }>(inbox.json.json).items[0]
    const unreadBefore = await callJson('/account/notifications/unreadCount', {}, visitorCtx)
    expect(testFixture<{ count: number }>(unreadBefore.json.json).count).toBe(1)

    const recalled = await callJson('/admin/notifications/recall', { id: item.id }, adminCtx)
    expect(recalled.status).toBe(200)
    expect(testFixture<{ id: string }>(recalled.json.json).id).toBe(item.id)
    expect(testFixture<{ recalledAt: string }>(recalled.json.json).recalledAt).toBeTruthy()

    const afterInbox = await callJson('/account/notifications/list', { tab: 'all', limit: 20 }, visitorCtx)
    expect(testFixture<{ items: unknown[] }>(afterInbox.json.json).items).toHaveLength(0)
    const unreadAfter = await callJson('/account/notifications/unreadCount', {}, visitorCtx)
    expect(testFixture<{ count: number }>(unreadAfter.json.json).count).toBe(0)
    const thread = await callRpc('/account/notifications/thread', { threadId: item.threadId }, visitorCtx)
    expect(thread.status).toBe(404)

    const again = await callJson('/admin/notifications/recall', { id: item.id }, adminCtx)
    expect(again.status).toBe(200)
    expect(testFixture<{ recalledAt: string }>(again.json.json).recalledAt).toBe(
      testFixture<{ recalledAt: string }>(recalled.json.json).recalledAt,
    )

    await drainRuntimeTasks()
    const auditRows = db.select().from(auditLog).where(eq(auditLog.action, 'notification_broadcast_recalled')).all()
    expect(auditRows).toHaveLength(1)
    expect(auditRows[0].resourceId).toBe(item.id)
  })

  it('recalls an admin-kind system alert under its own audit verb', async () => {
    const adminId = await seedUser('admin', 'admin')
    const adminCtx = makeAuthedCtx({ userId: String(adminId), role: 'admin', db })
    const row = notifyAdmins(
      db,
      {
        titleKey: 'notification.backup.cacheWipeFailed.title',
        bodyKey: 'notification.backup.cacheWipeFailed.body',
      },
      getBlogSettingsBundleSync(),
    )!

    const recalled = await callJson('/admin/notifications/recall', { id: String(row.id) }, adminCtx)
    expect(recalled.status).toBe(200)

    await drainRuntimeTasks()
    const rows = db.select().from(auditLog).where(eq(auditLog.action, 'notification_admin_recalled')).all()
    expect(rows).toHaveLength(1)
    expect(rows[0].resourceId).toBe(String(row.id))
  })

  it('refuses recall to non-admins', async () => {
    const adminId = await seedUser('admin', 'admin')
    const visitorId = await seedUser('visitor', 'visitor')
    const adminCtx = makeAuthedCtx({ userId: String(adminId), role: 'admin', db })
    const visitorCtx = makeAuthedCtx({ userId: String(visitorId), role: 'visitor', db })

    const sent = await callJson('/admin/notifications/sendBroadcast', { title: 'a', body: 'b' }, adminCtx)
    const id = testFixture<{ id: string }>(sent.json.json).id

    const res = await callRpc('/admin/notifications/recall', { id }, visitorCtx)
    expect(res.status).toBe(403)
  })

  it('refuses to recall a direct message', async () => {
    const adminId = await seedUser('admin', 'admin')
    const visitorId = await seedUser('visitor', 'visitor')
    const adminCtx = makeAuthedCtx({ userId: String(adminId), role: 'admin', db })

    const sent = await callJson(
      '/admin/notifications/sendDirect',
      { userId: String(visitorId), title: 'Hi', body: 'hello' },
      adminCtx,
    )
    const id = testFixture<{ id: string }>(sent.json.json).id

    const res = await callRpc('/admin/notifications/recall', { id }, adminCtx)
    expect(res.status).toBe(400)
  })
})
