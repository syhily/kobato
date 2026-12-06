import type { Database, DatabaseHandle } from '@kobato/db/sqlite/database'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { databaseOf } from '@kobato/db/sqlite/database'
import { finishJobRun, startJobRun } from '@kobato/server/infra/db/job-run-recorder'
import { onDevHostDispose, readDevHostValue, writeDevHostValue } from '@kobato/server/infra/dev-host-state'
import { registerShutdownHook, unregisterShutdownHook } from '@kobato/server/infra/lifecycle'
import { getLogger } from '@kobato/server/infra/logger'
import { registerProductStateReset } from '@kobato/server/infra/test-state'
import { isTraceActive, withSpanAsync } from '@kobato/server/infra/trace/facade'

const log = getLogger('job-registry')

export interface ScheduledJobTask {
  key: string
  recordHistory?: boolean
}

export interface ScheduledJobOptions {
  name: string
  nextDelayMs: () => number | null
  run: () => Promise<void> | void
  suspendedRetryMs?: number
  task?: ScheduledJobTask
}

export interface ScheduledJob {
  reschedule(): void
  stop(): void
}

export interface TaskLiveState {
  suspended: boolean
  nextRunAt: Date | null
  running: boolean
}

interface JobRegistration {
  name: string
  nextDelayMs: () => number | null
  run: () => Promise<void> | void
  task?: ScheduledJobTask
}

interface JobEntry extends JobRegistration {
  instance: ScheduledJob | undefined
}

const ENTRIES_KEY = 'infra/job-registry.entries'

const storedEntries = readDevHostValue(ENTRIES_KEY)
const entries: JobEntry[] = Array.isArray(storedEntries) ? unsafeCast<JobEntry[]>(storedEntries) : []
writeDevHostValue(ENTRIES_KEY, entries)

const taskStates = new Map<string, TaskLiveState>()

export function getSchedulerTaskState(taskKey: string): TaskLiveState | null {
  const state = taskStates.get(taskKey)
  return state === undefined ? null : { ...state }
}

export function __resetSchedulerTaskStatesForTests(): void {
  taskStates.clear()
}

registerProductStateReset(__resetSchedulerTaskStatesForTests)

interface TaskTracker {
  suspended(): void
  armed(delayMs: number): void
  started(): void
  finished(): void
}

function noop(): void {
  return undefined
}

const noopTracker: TaskTracker = { suspended: noop, armed: noop, started: noop, finished: noop }

function createTaskTracker(taskKey: string): TaskTracker {
  const state = taskStates.get(taskKey) ?? {
    suspended: false,
    nextRunAt: null,
    running: false,
  }
  taskStates.set(taskKey, state)
  return {
    suspended() {
      state.suspended = true
      state.nextRunAt = null
    },
    armed(delayMs: number) {
      state.suspended = false
      state.nextRunAt = new Date(Date.now() + delayMs)
    },
    started() {
      state.running = true
    },
    finished() {
      state.running = false
    },
  }
}

function wrapWithHistory(taskKey: string, run: () => Promise<void> | void): () => Promise<void> {
  return async () => {
    const runId = startJobRun(taskKey, 'scheduled')
    try {
      await run()
      finishJobRun(runId, 'success')
    } catch (error) {
      finishJobRun(runId, 'failed', error instanceof Error ? error.message : String(error))
      throw error
    }
  }
}

const REGISTERED_JOBS_KEY = 'infra/job-registry.registeredJobs'

const storedJobs = readDevHostValue(REGISTERED_JOBS_KEY)
const registeredJobs: ScheduledJob[] = Array.isArray(storedJobs) ? unsafeCast<ScheduledJob[]>(storedJobs) : []
writeDevHostValue(REGISTERED_JOBS_KEY, registeredJobs)

export const MAX_TIMER_DELAY_MS = 24 * 60 * 60 * 1000

export function scheduleJob(options: ScheduledJobOptions): ScheduledJob {
  const jobLog = getLogger(options.name)
  const suspendedRetryMs = options.suspendedRetryMs ?? 30_000
  let timer: NodeJS.Timeout | null = null

  const track = options.task === undefined ? noopTracker : createTaskTracker(options.task.key)
  const run = options.task?.recordHistory === true ? wrapWithHistory(options.task.key, options.run) : options.run
  const traceAttributes =
    options.task === undefined
      ? { 'job.name': options.name }
      : { 'job.name': options.name, 'job.task_key': options.task.key }
  const execute = (): Promise<void> | void =>
    isTraceActive()
      ? withSpanAsync('job.run', { attributes: traceAttributes }, async (span) => {
          await run()
          span.setStatus('ok')
        })
      : run()

  const job: ScheduledJob = {
    reschedule() {
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      if (!registeredJobs.includes(job)) {
        registeredJobs.push(job)
      }
      let delayMs: number | null
      try {
        delayMs = options.nextDelayMs()
      } catch (error) {
        jobLog.error('scheduled job failed to compute its next run', {
          err: error instanceof Error ? error.message : String(error),
        })
        delayMs = suspendedRetryMs
      }
      if (delayMs === null) {
        track.suspended()
        timer = setTimeout(() => job.reschedule(), suspendedRetryMs)
      } else if (delayMs > MAX_TIMER_DELAY_MS) {
        timer = setTimeout(() => job.reschedule(), MAX_TIMER_DELAY_MS)
      } else {
        track.armed(delayMs)
        timer = setTimeout(() => {
          void (async () => {
            track.started()
            try {
              await execute()
            } catch (error) {
              jobLog.error('scheduled job run failed', { err: error instanceof Error ? error.message : String(error) })
            } finally {
              track.finished()
              job.reschedule()
            }
          })()
        }, delayMs)
      }
      timer.unref()
    },
    stop() {
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      const index = registeredJobs.indexOf(job)
      if (index !== -1) {
        registeredJobs.splice(index, 1)
      }
    },
  }

  registeredJobs.push(job)
  job.reschedule()
  return job
}

export function stopAllScheduledJobs(): void {
  for (let i = registeredJobs.length - 1; i >= 0; i--) {
    registeredJobs[i]!.stop()
  }
}

const stopAllJobsHook = async (): Promise<void> => {
  stopAllScheduledJobs()
}
registerShutdownHook(stopAllJobsHook, 0)
onDevHostDispose('infra/job-registry', () => {
  unregisterShutdownHook(stopAllJobsHook)
})

export function registerJob(registration: JobRegistration): void {
  const index = entries.findIndex((entry) => entry.name === registration.name)
  if (index !== -1) {
    const armed = entries[index]!.instance !== undefined
    entries[index]!.instance?.stop()
    entries[index] = { ...registration, instance: undefined }
    if (armed) {
      arm(entries[index]!)
    }
    return
  }
  entries.push({ ...registration, instance: undefined })
}

let getHandle: (() => DatabaseHandle) | null = null

export function setJobHandleGetter(deps: { getDatabaseHandle: () => DatabaseHandle }): void {
  getHandle = deps.getDatabaseHandle
}

export function jobHandle(): DatabaseHandle {
  if (getHandle === null) {
    throw new Error('background job evaluated before the database handle was wired')
  }
  return getHandle()
}

export function jobDb(): Database {
  return databaseOf(jobHandle())
}

function arm(entry: JobEntry): void {
  entry.instance ??= scheduleJob({
    name: entry.name,
    nextDelayMs: entry.nextDelayMs,
    run: entry.run,
    task: entry.task,
  })
  entry.instance.reschedule()
}

export function startJob(name: string): void {
  const entry = entries.find((candidate) => candidate.name === name)
  if (!entry) {
    return
  }
  arm(entry)
}

export function startAllRegisteredJobs(): void {
  for (const entry of entries) {
    arm(entry)
  }
  log.debug('background jobs started', { count: entries.length })
}

export function rescheduleJob(name: string): void {
  entries.find((candidate) => candidate.name === name)?.instance?.reschedule()
}

export function __resetJobRegistrationsForTests(): void {
  for (const entry of entries) {
    entry.instance?.stop()
  }
  entries.length = 0
}

export function __resetJobHandleForTests(): void {
  getHandle = null
}
