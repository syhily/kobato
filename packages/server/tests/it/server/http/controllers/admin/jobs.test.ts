import { TASK_CATALOG } from '@kobato/api/contracts/admin/jobs'
import {
  markWebmentionInboxRetry,
  upsertWebmentionInbox,
} from '@kobato/db/sqlite/operations/engagement/webmention-inbox'
import { upsertWebmentionOutbox } from '@kobato/db/sqlite/operations/engagement/webmention-outbox'
import { webmentionInbox, webmentionOutbox } from '@kobato/db/sqlite/schema/webmention'
import { adminJobsRouter } from '@kobato/server/http/controllers/admin/jobs.controller'
import { finishJobRun, startJobRun } from '@kobato/server/infra/db/job-run-recorder'
import { clearSchedulerTaskStates, stopAllScheduledJobs } from '@kobato/server/infra/job-registry'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeAuthedCtx } from '@kobato/server/tests/utils/mock-ctx'
import { getTestRuntime } from '@kobato/server/tests/utils/test-runtime'
import { call } from '@orpc/server'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()
const ctx = makeAuthedCtx({ role: 'admin', db, runtime: getTestRuntime() })

beforeEach(async () => {
  await clearAllTables(db)
})

afterEach(() => {
  stopAllScheduledJobs()
  clearSchedulerTaskStates()
})

describe('adminJobsRouter.list', () => {
  it('returns one summary per catalog task plus the storage migration DTO', async () => {
    const res = await call(adminJobsRouter.list, undefined, { context: ctx })
    expect(res.tasks).toHaveLength(TASK_CATALOG.length)
    expect(res.tasks.map((task) => task.taskKey)).toEqual(TASK_CATALOG.map((task) => task.key))
    for (const task of res.tasks) {
      expect(task.label.length).toBeGreaterThan(0)
      expect(task.lastRun).toBeNull()
    }
    expect(res.tasks.find((task) => task.taskKey === 'backup')!.liveState).toBeNull()
    expect(res.storageMigration.phase).toBe('idle')
  })

  it('merges the latest job_run row into the task summary', async () => {
    const runId = startJobRun(db, 'backup', 'manual')
    finishJobRun(db, runId, 'failed', 'disk full')

    const res = await call(adminJobsRouter.list, undefined, { context: ctx })
    const backup = res.tasks.find((task) => task.taskKey === 'backup')!
    expect(backup.lastRun).not.toBeNull()
    expect(backup.lastRun!.status).toBe('failed')
    expect(backup.lastRun!.trigger).toBe('manual')
    expect(backup.lastRun!.error).toBe('disk full')
    expect(backup.lastRun!.durationMs).toBeGreaterThanOrEqual(0)
    expect(res.tasks.find((task) => task.taskKey === 'geoip-update')!.lastRun).toBeNull()
  })

  it('merges the live scheduler state for armed tasks', async () => {
    const rt = getTestRuntime()
    rt.jobs.register({ name: 'test.backup', task: { key: 'backup' }, nextDelayMs: () => 60_000, run: () => undefined })
    rt.jobs.reschedule('test.backup')

    const res = await call(adminJobsRouter.list, undefined, { context: ctx })
    const backup = res.tasks.find((task) => task.taskKey === 'backup')!
    expect(backup.liveState).toMatchObject({ suspended: false, running: false })
    expect(typeof backup.liveState!.nextRunAt).toBe('string')
  })

  it('aggregates the webmention queue stats (outbox depth/attention, inbox depth/attention)', async () => {
    await upsertWebmentionOutbox(db, { sourceUrl: 'https://a.example/1', targetUrl: 'https://b.example/1' })
    await upsertWebmentionOutbox(db, { sourceUrl: 'https://a.example/2', targetUrl: 'https://b.example/2' })
    await db
      .update(webmentionOutbox)
      .set({ status: 'failed' })
      .where(eq(webmentionOutbox.sourceUrl, 'https://a.example/2'))
    await upsertWebmentionInbox(db, { sourceUrl: 'https://c.example/1', targetUrl: 'https://d.example/1' })
    await upsertWebmentionInbox(db, { sourceUrl: 'https://c.example/2', targetUrl: 'https://d.example/2' })
    const inboxRow = await db.select().from(webmentionInbox).limit(1)
    await markWebmentionInboxRetry(db, inboxRow[0].id, 1, new Date(Date.now() + 60_000), 'fetch failed')

    const res = await call(adminJobsRouter.list, undefined, { context: ctx })
    const outbox = res.tasks.find((task) => task.taskKey === 'webmention-outbox')!
    expect(outbox.queue).toMatchObject({ depth: 1, attentionCount: 1 })
    expect(typeof outbox.queue!.nextDueAt).toBe('string')
    const inbox = res.tasks.find((task) => task.taskKey === 'webmention-inbox')!
    expect(inbox.queue).toMatchObject({ depth: 2, attentionCount: 1 })
    expect(typeof inbox.queue!.nextDueAt).toBe('string')
    const reverify = res.tasks.find((task) => task.taskKey === 'webmention-reverify')!
    expect(reverify.queue).toEqual({ depth: 0, nextDueAt: null, attentionCount: null })
    expect(res.tasks.find((task) => task.taskKey === 'backup')!.queue).toBeNull()
  })
})

describe('adminJobsRouter.history', () => {
  it('paginates newest-first with total and hasMore', async () => {
    for (let i = 0; i < 3; i++) {
      const id = startJobRun(db, 'backup', 'scheduled')!
      finishJobRun(db, id, 'success', undefined)
    }
    const manualId = startJobRun(db, 'backup', 'manual')!
    finishJobRun(db, manualId, 'failed', 'conflict')

    const page1 = await call(adminJobsRouter.history, { taskKey: 'backup', offset: 0, limit: 2 }, { context: ctx })
    expect(page1.total).toBe(4)
    expect(page1.items).toHaveLength(2)
    expect(page1.hasMore).toBe(true)
    expect(page1.items[0].trigger).toBe('manual')
    expect(page1.items[0].status).toBe('failed')

    const page2 = await call(adminJobsRouter.history, { taskKey: 'backup', offset: 2, limit: 2 }, { context: ctx })
    expect(page2.items).toHaveLength(2)
    expect(page2.hasMore).toBe(false)

    const empty = await call(adminJobsRouter.history, { taskKey: 'kv-sweep' }, { context: ctx })
    expect(empty).toEqual({ items: [], total: 0, hasMore: false })
  })
})
