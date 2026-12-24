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
import { CallbackSlot, defineSharedInstance, sharedInstance } from '@kobato/server/infra/shared-instance'

const log = getLogger('job-run-recorder')

const ERROR_MAX_CHARS = 500
export const JOB_RUN_RETENTION_DAYS = 30
export const JOB_RUN_KEEP_PER_TASK = 200
export const JOB_FAILURE_NOTIFY_DEDUPE_MS = 24 * 60 * 60 * 1000

export interface JobFailureNotice {
  taskKey: string
  error: string | null
}

const dbSlotKey = defineSharedInstance<CallbackSlot<() => Database>>('infra/job-run-recorder.db')
const resolveDbSlot = sharedInstance(dbSlotKey, () => new CallbackSlot<() => Database>())
const notifierSlotKey = defineSharedInstance<CallbackSlot<(info: JobFailureNotice) => void>>(
  'infra/job-run-recorder.notifier',
)
const notifyFailureSlot = sharedInstance(notifierSlotKey, () => new CallbackSlot<(info: JobFailureNotice) => void>())
const noticeTimesKey = defineSharedInstance<Map<string, number>>('infra/job-run-recorder.notice-times')
const lastFailureNoticeAt = sharedInstance(noticeTimesKey, () => new Map<string, number>())

export function wireJobFailureNotifier(cb: (info: JobFailureNotice) => void): void {
  notifyFailureSlot.set(cb)
}

export function resetJobFailureNotifier(): void {
  notifyFailureSlot.clear()
  lastFailureNoticeAt.clear()
}

export function __resetJobRunRecorderForTests(): void {
  resolveDbSlot.clear()
  resetJobFailureNotifier()
}

function maybeNotifyFailure(taskKey: string, error: string | null): void {
  const notifyFailure = notifyFailureSlot.require('job failure notices ran before wireJobFailureNotifier')
  const now = Date.now()
  const last = lastFailureNoticeAt.get(taskKey)
  if (last !== undefined && now - last < JOB_FAILURE_NOTIFY_DEDUPE_MS) {
    return
  }
  lastFailureNoticeAt.set(taskKey, now)
  try {
    notifyFailure({ taskKey, error })
  } catch (cause) {
    log.warn('job failure notifier threw', { taskKey, err: cause instanceof Error ? cause.message : String(cause) })
  }
}

export function wireJobRunRecorder(deps: { getDb: () => Database }): void {
  resolveDbSlot.set(deps.getDb)
}

export function sweepOrphanedJobRuns(db: Database): void {
  try {
    sweepOrphanedJobRunsOp(db, JOB_RUN_ERROR_PROCESS_RESTART)
  } catch (error) {
    log.warn('orphan job_run sweep failed', { err: error instanceof Error ? error.message : String(error) })
  }
}

export function startJobRun(taskKey: string, trigger: JobRunTrigger): number | null {
  const resolveDb = resolveDbSlot.require('job run recorder used before wireJobRunRecorder')
  try {
    return startJobRunOp(resolveDb(), taskKey, trigger)
  } catch (error) {
    log.warn('startJobRun failed', { taskKey, err: error instanceof Error ? error.message : String(error) })
    return null
  }
}

export function finishJobRun(runId: number | null, status: 'success' | 'failed' | 'cancelled', error?: string): void {
  const resolveDb = resolveDbSlot.require('job run recorder used before wireJobRunRecorder')
  if (runId === null) {
    return
  }
  const truncatedError = error === undefined ? null : error.slice(0, ERROR_MAX_CHARS)
  let taskKey: string | null
  try {
    taskKey = finishJobRunOp(resolveDb(), runId, status, truncatedError)
  } catch (cause) {
    log.warn('finishJobRun failed', { runId, err: cause instanceof Error ? cause.message : String(cause) })
    return
  }
  if (status === 'failed' && taskKey !== null) {
    maybeNotifyFailure(taskKey, truncatedError)
  }
}

export function listJobRuns(filter: { taskKey: string; offset: number; limit: number }): {
  items: JobRunRow[]
  total: number
} {
  const resolveDb = resolveDbSlot.require('job run recorder used before wireJobRunRecorder')
  return listJobRunsOp(resolveDb(), filter)
}

export function latestJobRunsByTask(): Map<string, JobRunRow> {
  const resolveDb = resolveDbSlot.require('job run recorder used before wireJobRunRecorder')
  return latestJobRunsByTaskOp(resolveDb())
}

export function pruneJobRuns(db: Database, now: Date = new Date()): number {
  return pruneJobRunsOp(db, JOB_RUN_RETENTION_DAYS, JOB_RUN_KEEP_PER_TASK, now)
}
