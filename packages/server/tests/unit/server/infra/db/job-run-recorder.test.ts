import { openDatabase } from '@kobato/db/sqlite/database'
import { migrateDatabase } from '@kobato/db/sqlite/migrate'
import { JOB_RUN_KEEP_PER_TASK, JobRunRecorder } from '@kobato/server/infra/db/job-run-recorder'
import { afterEach, describe, expect, it, vi } from 'vitest'

describe('JobRunRecorder (instance-scoped recorder bound to its own db)', () => {
  const handle = openDatabase(':memory:')
  migrateDatabase(handle.db)

  afterEach(() => {
    vi.useRealTimers()
  })

  it('records start and finish rows on its own instance db without global wiring', () => {
    const onFailure = vi.fn()
    const recorder = new JobRunRecorder(() => handle.db, onFailure)
    const id = recorder.start('backup', 'manual')
    expect(id).not.toBeNull()
    recorder.finish(id, 'failed', 'boom')
    expect(onFailure).toHaveBeenCalledWith({ taskKey: 'backup', error: 'boom' })
  })

  it('ignores null run ids without throwing', () => {
    const onFailure = vi.fn()
    const recorder = new JobRunRecorder(() => handle.db, onFailure)
    expect(() => recorder.finish(null, 'failed', 'boom')).not.toThrow()
    expect(onFailure).not.toHaveBeenCalled()
  })

  it('keeps per-task dedupe state inside the instance recorder', () => {
    let now = 10_000
    const onFailure = vi.fn()
    const recorder = new JobRunRecorder(
      () => handle.db,
      onFailure,
      () => now,
    )
    recorder.finish(recorder.start('backup', 'manual'), 'failed', 'one')
    recorder.finish(recorder.start('backup', 'manual'), 'failed', 'two')
    expect(onFailure).toHaveBeenCalledTimes(1)
    now += 25 * 60 * 60 * 1000
    recorder.finish(recorder.start('backup', 'manual'), 'failed', 'three')
    expect(onFailure).toHaveBeenCalledTimes(2)
    expect(JOB_RUN_KEEP_PER_TASK).toBe(200)
  })
})
