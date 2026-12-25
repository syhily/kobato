import type { Database } from '@kobato/db/sqlite/database'

import { JOB_RUN_ERROR_PROCESS_RESTART, type JobRunTrigger } from '@kobato/api/contracts/admin/jobs'
import {
  finishJobRun as finishJobRunOp,
  latestJobRunsByTask as latestJobRunsByTaskOp,
  listJobRuns as listJobRunsOp,
  pruneJobRuns as pruneJobRunsOp,
  startJobRun as startJobRunOp,
  sweepOrphanedJobRuns as sweepOrphanedJobRunsOp,
  type JobRunRow,
} from '@kobato/db/sqlite/operations/system/job-run'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('job-run-recorder')

const ERROR_MAX_CHARS = 500
const JOB_RUN_RETENTION_DAYS = 30
export const JOB_RUN_KEEP_PER_TASK = 200
export const JOB_FAILURE_NOTIFY_DEDUPE_MS = 24 * 60 * 60 * 1000

export interface JobFailureNotice {
  taskKey: string
  error: string | null
}

export function sweepOrphanedJobRuns(db: Database): void {
  try {
    sweepOrphanedJobRunsOp(db, JOB_RUN_ERROR_PROCESS_RESTART)
  } catch (error) {
    log.warn('orphan job_run sweep failed', { err: error instanceof Error ? error.message : String(error) })
  }
}

function startJobRunDirect(db: Database, taskKey: string, trigger: JobRunTrigger): number | null {
  try {
    return startJobRunOp(db, taskKey, trigger)
  } catch (error) {
    log.warn('startJobRun failed', { taskKey, err: error instanceof Error ? error.message : String(error) })
    return null
  }
}

export function startJobRun(db: Database, taskKey: string, trigger: JobRunTrigger): number | null {
  return startJobRunDirect(db, taskKey, trigger)
}

export class JobRunRecorder {
  private readonly lastFailureNoticeAt = new Map<string, number>()

  constructor(
    private readonly getDb: () => Database,
    private readonly onFailure: (info: JobFailureNotice) => void,
    private readonly now: () => number = () => Date.now(),
  ) {}

  start(taskKey: string, trigger: JobRunTrigger): number | null {
    return startJobRunDirect(this.getDb(), taskKey, trigger)
  }

  finish(runId: number | null, status: 'success' | 'failed' | 'cancelled', error?: string): void {
    if (runId === null) {
      return
    }
    const db = this.getDb()
    const truncatedError = error === undefined ? null : error.slice(0, ERROR_MAX_CHARS)
    let taskKey: string | null
    try {
      taskKey = finishJobRunOp(db, runId, status, truncatedError)
    } catch (cause) {
      log.warn('finishJobRun failed', { runId, err: cause instanceof Error ? cause.message : String(cause) })
      return
    }
    if (status === 'failed' && taskKey !== null) {
      this.maybeNotifyFailure(taskKey, truncatedError)
    }
  }

  private maybeNotifyFailure(taskKey: string, error: string | null): void {
    const now = this.now()
    const last = this.lastFailureNoticeAt.get(taskKey)
    if (last !== undefined && now - last < JOB_FAILURE_NOTIFY_DEDUPE_MS) {
      return
    }
    this.lastFailureNoticeAt.set(taskKey, now)
    try {
      this.onFailure({ taskKey, error })
    } catch (cause) {
      log.warn('job failure notifier threw', { taskKey, err: cause instanceof Error ? cause.message : String(cause) })
    }
  }
}

export function finishJobRun(
  db: Database,
  runId: number | null,
  status: 'success' | 'failed' | 'cancelled',
  error?: string,
): string | null {
  if (runId === null) {
    return null
  }
  try {
    return finishJobRunOp(db, runId, status, error === undefined ? null : error.slice(0, ERROR_MAX_CHARS))
  } catch (cause) {
    log.warn('finishJobRun failed', { runId, err: cause instanceof Error ? cause.message : String(cause) })
    return null
  }
}

export function listJobRuns(
  db: Database,
  filter: { taskKey: string; offset: number; limit: number },
): { items: JobRunRow[]; total: number } {
  return listJobRunsOp(db, filter)
}

export function latestJobRunsByTask(db: Database): Map<string, JobRunRow> {
  return latestJobRunsByTaskOp(db)
}

export function pruneJobRuns(db: Database, now: Date = new Date()): number {
  return pruneJobRunsOp(db, JOB_RUN_RETENTION_DAYS, JOB_RUN_KEEP_PER_TASK, now)
}
