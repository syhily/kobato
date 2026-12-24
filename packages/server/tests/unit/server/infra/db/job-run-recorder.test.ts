import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  finishJobRun,
  latestJobRunsByTask,
  listJobRuns,
  __resetJobRunRecorderForTests,
  startJobRun,
  wireJobFailureNotifier,
} from '../../../../../src/infra/db/job-run-recorder'

describe('infra/db/job-run-recorder — unwired', () => {
  beforeEach(() => {
    __resetJobRunRecorderForTests()
  })

  afterEach(() => {
    __resetJobRunRecorderForTests()
  })

  it('startJobRun throws before the boot wired the recorder', () => {
    expect(() => startJobRun('backup', 'scheduled')).toThrow('job run recorder used before wireJobRunRecorder')
  })

  it('finishJobRun throws with or without a run id', () => {
    expect(() => finishJobRun(1, 'failed', 'boom')).toThrow('job run recorder used before wireJobRunRecorder')
    expect(() => finishJobRun(null, 'success')).toThrow('job run recorder used before wireJobRunRecorder')
  })

  it('a wired notifier cannot mask the unwired recorder', () => {
    const notify = vi.fn()
    wireJobFailureNotifier(notify)

    expect(() => finishJobRun(1, 'failed', 'boom')).toThrow('job run recorder used before wireJobRunRecorder')
    expect(notify).not.toHaveBeenCalled()
  })

  it('listJobRuns throws instead of returning an empty page', () => {
    expect(() => listJobRuns({ taskKey: 'backup', offset: 0, limit: 20 })).toThrow(
      'job run recorder used before wireJobRunRecorder',
    )
  })

  it('latestJobRunsByTask throws instead of returning an empty map', () => {
    expect(() => latestJobRunsByTask()).toThrow('job run recorder used before wireJobRunRecorder')
  })
})
