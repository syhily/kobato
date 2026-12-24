import type { TaskKey } from '@kobato/api/contracts/admin/jobs'
import type { Database, DatabaseHandle } from '@kobato/db/sqlite/database'

import { finishJobRun, startJobRun } from '@kobato/server/infra/db/job-run-recorder'
import { onDevHostDispose, readDevHostValue, writeDevHostValue } from '@kobato/server/infra/dev-host-state'
import { registerShutdownHook, unregisterShutdownHook } from '@kobato/server/infra/lifecycle'
import { getLogger } from '@kobato/server/infra/logger'
import { registerProductStateReset } from '@kobato/server/infra/test-state'
import { isTraceActive, withSpanAsync } from '@kobato/server/infra/trace/facade'

const log = getLogger('job-registry')

export interface ScheduledJobTask {
  key: TaskKey
  recordHistory?: boolean
}

export interface JobRegistration {
  name: string
  nextDelayMs: () => number | null
  run: () => Promise<void> | void
  task?: ScheduledJobTask
}

export interface JobHandle {
  reschedule(): void
  stop(): void
}

export interface RegisteredJobSnapshot {
  name: string
  taskKey: TaskKey | undefined
}

interface JobEntry extends JobRegistration {
  instance: JobHandle | undefined
}

export interface TaskLiveState {
  suspended: boolean
  nextRunAt: Date | null
  running: boolean
}

const ENTRIES_KEY = 'infra/job-registry.entries'

function isJobEntryArray(value: unknown): value is JobEntry[] {
  return (
    Array.isArray(value) &&
    value.every((item) => typeof item === 'object' && item !== null && 'name' in item && 'run' in item)
  )
}

const storedEntries: unknown = readDevHostValue(ENTRIES_KEY)
const entries: JobEntry[] = isJobEntryArray(storedEntries) ? storedEntries : []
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
      try {
        finishJobRun(runId, 'failed', error instanceof Error ? error.message : String(error))
      } catch (wiringError) {
        log.error('job history recording failed', {
          taskKey,
          err: wiringError instanceof Error ? wiringError.message : String(wiringError),
        })
      }
      throw error
    }
  }
}

const SUSPENDED_RETRY_MS = 30_000

export const MAX_TIMER_DELAY_MS = 24 * 60 * 60 * 1000

function createJob(registration: JobRegistration): JobHandle {
  const jobLog = getLogger(registration.name)
  let timer: NodeJS.Timeout | null = null
  let stopped = false

  const track = registration.task === undefined ? noopTracker : createTaskTracker(registration.task.key)
  const run =
    registration.task?.recordHistory === true
      ? wrapWithHistory(registration.task.key, registration.run)
      : registration.run
  const traceAttributes =
    registration.task === undefined
      ? { 'job.name': registration.name }
      : { 'job.name': registration.name, 'job.task_key': registration.task.key }
  const execute = (): Promise<void> | void =>
    isTraceActive()
      ? withSpanAsync('job.run', { attributes: traceAttributes }, async (span) => {
          await run()
          span.setStatus('ok')
        })
      : run()

  const job: JobHandle = {
    reschedule() {
      stopped = false
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      let delayMs: number | null
      try {
        delayMs = registration.nextDelayMs()
      } catch (error) {
        jobLog.error('scheduled job failed to compute its next run', {
          err: error instanceof Error ? error.message : String(error),
        })
        delayMs = SUSPENDED_RETRY_MS
      }
      if (delayMs === null) {
        track.suspended()
        timer = setTimeout(() => job.reschedule(), SUSPENDED_RETRY_MS)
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
              if (!stopped) {
                job.reschedule()
              }
            }
          })()
        }, delayMs)
      }
      timer.unref()
    },
    stop() {
      stopped = true
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
    },
  }

  return job
}

function arm(entry: JobEntry): void {
  entry.instance ??= createJob(entry)
  entry.instance.reschedule()
}

function entryByName(name: string): JobEntry | undefined {
  return entries.find((candidate) => candidate.name === name)
}

export function rescheduleJobByName(name: string): void {
  armByName(name)
}

function armByName(name: string): void {
  const entry = entryByName(name)
  if (entry !== undefined) {
    arm(entry)
  }
}

function disarmByName(name: string): void {
  const entry = entryByName(name)
  if (entry === undefined) {
    return
  }
  entry.instance?.stop()
  entry.instance = undefined
}

export function registerJob(registration: JobRegistration): JobHandle {
  const index = entries.findIndex((entry) => entry.name === registration.name)
  if (index !== -1) {
    const armed = entries[index]!.instance !== undefined
    entries[index]!.instance?.stop()
    entries[index] = { ...registration, instance: undefined }
    if (armed) {
      arm(entries[index]!)
    }
  } else {
    entries.push({ ...registration, instance: undefined })
  }
  return {
    reschedule() {
      armByName(registration.name)
    },
    stop() {
      disarmByName(registration.name)
    },
  }
}

export function __registeredJobsForTests(): RegisteredJobSnapshot[] {
  return entries.map((entry) => ({ name: entry.name, taskKey: entry.task?.key }))
}

export function startAllRegisteredJobs(): void {
  for (const entry of entries) {
    arm(entry)
  }
  log.debug('background jobs started', { count: entries.length })
}

export function stopAllScheduledJobs(): void {
  for (const entry of entries) {
    entry.instance?.stop()
    entry.instance = undefined
  }
}

const stopAllJobsHook = async (): Promise<void> => {
  stopAllScheduledJobs()
}
registerShutdownHook(stopAllJobsHook, 0)
onDevHostDispose('infra/job-registry', () => {
  unregisterShutdownHook(stopAllJobsHook)
})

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
  return jobHandle().db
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
