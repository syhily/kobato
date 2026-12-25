import { JOB_RUN_ERROR_PROCESS_RESTART } from '@kobato/api/contracts/admin/jobs'
import { jobRun } from '@kobato/db/sqlite/schema/job-run'
import {
  JOB_FAILURE_NOTIFY_DEDUPE_MS,
  JOB_RUN_KEEP_PER_TASK,
  finishJobRun,
  latestJobRunsByTask,
  listJobRuns,
  pruneJobRuns,
  startJobRun,
  sweepOrphanedJobRuns,
  JobRunRecorder,
} from '@kobato/server/infra/db/job-run-recorder'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
})

function insertRow(values: { taskKey: string; startedAt?: Date; status?: 'running' | 'success' | 'failed' }): number {
  const result = db
    .insert(jobRun)
    .values({
      taskKey: values.taskKey,
      trigger: 'scheduled',
      status: values.status ?? 'success',
      startedAt: values.startedAt ?? new Date(),
    })
    .run()
  return Number(result.lastInsertRowid)
}

describe('job-run-recorder — start/finish', () => {
  it('round-trips a success row with duration and no error', () => {
    const id = startJobRun(db, 'backup', 'manual')
    expect(id).not.toBeNull()

    finishJobRun(db, id, 'success', undefined)

    const row = db.select().from(jobRun).where(eq(jobRun.id, id!)).get()!
    expect(row.status).toBe('success')
    expect(row.trigger).toBe('manual')
    expect(row.finishedAt).toBeInstanceOf(Date)
    expect(row.durationMs).toBeGreaterThanOrEqual(0)
    expect(row.error).toBeNull()
  })

  it('records failures with the error message truncated to 500 chars', () => {
    const id = startJobRun(db, 'backup', 'scheduled')!
    finishJobRun(db, id, 'failed', 'x'.repeat(1000))

    const row = db.select().from(jobRun).where(eq(jobRun.id, id)).get()!
    expect(row.status).toBe('failed')
    expect(row.error).toHaveLength(500)
  })

  it('finishJobRun on an unknown id is a no-op', () => {
    expect(() => finishJobRun(db, 999_999, 'success', undefined)).not.toThrow()
  })
})

describe('job-run-recorder — failure notifier', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('invokes the notifier on a failed finish only', () => {
    const notify = vi.fn()
    const recorder = new JobRunRecorder(() => db, notify)
    const failed = recorder.start('backup', 'scheduled')!
    recorder.finish(failed, 'failed', 'boom')
    expect(notify).toHaveBeenCalledTimes(1)
    expect(notify).toHaveBeenCalledWith({ taskKey: 'backup', error: 'boom' })

    recorder.finish(recorder.start('backup', 'scheduled'), 'success')
    recorder.finish(recorder.start('backup', 'scheduled'), 'cancelled')
    expect(notify).toHaveBeenCalledTimes(1)
  })

  it('passes a null error when the failure carries no message', () => {
    const notify = vi.fn()
    const recorder = new JobRunRecorder(() => db, notify)
    recorder.finish(recorder.start('backup', 'scheduled'), 'failed', undefined)
    expect(notify).toHaveBeenCalledWith({ taskKey: 'backup', error: null })
  })

  it('dedupes per task key inside the window and re-notifies after it', () => {
    vi.useFakeTimers()
    const notify = vi.fn()
    const recorder = new JobRunRecorder(
      () => db,
      notify,
      () => Date.now(),
    )
    recorder.finish(recorder.start('backup', 'scheduled'), 'failed', 'one')
    recorder.finish(recorder.start('backup', 'scheduled'), 'failed', 'two')
    expect(notify).toHaveBeenCalledTimes(1)

    recorder.finish(recorder.start('geoip', 'scheduled'), 'failed', 'three')
    expect(notify).toHaveBeenCalledTimes(2)

    vi.setSystemTime(Date.now() + JOB_FAILURE_NOTIFY_DEDUPE_MS + 1)
    recorder.finish(recorder.start('backup', 'scheduled'), 'failed', 'four')
    expect(notify).toHaveBeenCalledTimes(3)
    expect(notify).toHaveBeenLastCalledWith({ taskKey: 'backup', error: 'four' })
  })

  it('never lets a throwing notifier break the finish', () => {
    const recorder = new JobRunRecorder(
      () => db,
      () => {
        throw new Error('notifier bug')
      },
    )
    const id = recorder.start('backup', 'scheduled')!
    expect(() => recorder.finish(id, 'failed', 'boom')).not.toThrow()
    const row = db.select().from(jobRun).where(eq(jobRun.id, id)).get()!
    expect(row.status).toBe('failed')
    expect(row.error).toBe('boom')
  })

  it('stays silent for an unknown run id', () => {
    const notify = vi.fn()
    const recorder = new JobRunRecorder(() => db, notify)

    recorder.finish(999_999, 'failed', 'boom')
    expect(notify).not.toHaveBeenCalled()
  })
})

describe('job-run-recorder — orphan sweep', () => {
  it('marks leftover running rows failed', () => {
    const id = insertRow({ taskKey: 'backup', status: 'running' })

    sweepOrphanedJobRuns(db)

    const row = db.select().from(jobRun).where(eq(jobRun.id, id)).get()!
    expect(row.status).toBe('failed')
    expect(row.error).toBe(JOB_RUN_ERROR_PROCESS_RESTART)
    expect(row.finishedAt).toBeInstanceOf(Date)
  })
})

describe('job-run-recorder — queries', () => {
  it('latestJobRunsByTask returns the newest row per task', () => {
    insertRow({ taskKey: 'backup', startedAt: new Date('2026-01-01T00:00:00Z'), status: 'failed' })
    const newest = insertRow({ taskKey: 'backup', startedAt: new Date('2026-01-02T00:00:00Z') })
    const other = insertRow({ taskKey: 'kv-sweep' })

    const latest = latestJobRunsByTask(db)
    expect(latest.size).toBe(2)
    expect(latest.get('backup')!.id).toBe(newest)
    expect(latest.get('kv-sweep')!.id).toBe(other)
  })

  it('listJobRuns paginates newest-first with a total', () => {
    for (let i = 0; i < 5; i++) {
      insertRow({ taskKey: 'backup', startedAt: new Date(2026, 0, 1, i) })
    }
    insertRow({ taskKey: 'kv-sweep' })

    const page1 = listJobRuns(db, { taskKey: 'backup', offset: 0, limit: 2 })
    expect(page1.total).toBe(5)
    expect(page1.items).toHaveLength(2)
    expect(page1.items[0].startedAt.getTime()).toBeGreaterThan(page1.items[1].startedAt.getTime())

    const page3 = listJobRuns(db, { taskKey: 'backup', offset: 4, limit: 2 })
    expect(page3.total).toBe(5)
    expect(page3.items).toHaveLength(1)
  })
})

describe('job-run-recorder — pruneJobRuns', () => {
  it('drops rows older than 30 days and trims each task to the newest 200', () => {
    const now = new Date()
    const old = new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000)
    insertRow({ taskKey: 'backup', startedAt: old })
    insertRow({ taskKey: 'backup', startedAt: old })
    insertRow({ taskKey: 'backup' })
    for (let i = 0; i < JOB_RUN_KEEP_PER_TASK + 5; i++) {
      insertRow({ taskKey: 'kv-sweep', startedAt: new Date(now.getTime() - i * 1000) })
    }

    const deleted = pruneJobRuns(db, now)

    expect(deleted).toBe(2 + 5)
    expect(listJobRuns(db, { taskKey: 'backup', offset: 0, limit: 100 }).total).toBe(1)
    const swept = listJobRuns(db, { taskKey: 'kv-sweep', offset: 0, limit: 300 })
    expect(swept.total).toBe(JOB_RUN_KEEP_PER_TASK)
    expect(
      swept.items.every((row) => row.startedAt.getTime() >= now.getTime() - (JOB_RUN_KEEP_PER_TASK - 1) * 1000),
    ).toBe(true)
  })
})
