import type { TaskKey } from '@kobato/api/contracts/admin/jobs'
import type { Database, DatabaseHandle } from '@kobato/db/sqlite/database'
import type { SettingsReader } from '@kobato/server/infra/settings-holder'

import { getLogger } from '@kobato/server/infra/logger'
import { RateLimiterRegistry } from '@kobato/server/infra/rate-limit'
import { StorageRegistry } from '@kobato/server/infra/storage/registry'
import { isTraceActive, withSpanAsync } from '@kobato/server/infra/trace/facade'

const log = getLogger('job-scheduler')

export interface ScheduledJobTask {
  key: TaskKey
  recordHistory?: boolean
}

export interface JobRunContext {
  runtime: import('@kobato/server/infra/runtime').AppRuntime
  db: Database
  handle: DatabaseHandle
  settings: SettingsReader
  storage: StorageRegistry
  rateLimits: RateLimiterRegistry
  jobs: JobScheduler
}

export interface JobDefinition {
  name: string
  nextDelayMs: (ctx: JobRunContext) => number | null
  run: (ctx: JobRunContext) => Promise<void> | void
  task?: ScheduledJobTask
}

export interface JobHistorySink {
  start(taskKey: string, trigger: 'scheduled'): number | null
  finish(runId: number | null, status: 'success' | 'failed', error?: string): void
}

export interface JobHandle {
  reschedule(): void
  stop(): void
}

export interface TaskLiveState {
  suspended: boolean
  nextRunAt: Date | null
  running: boolean
}

interface JobEntry {
  definition: JobDefinition
  instance: JobHandle | undefined
}

const noop = (): void => undefined
const noopTracker = { suspended: noop, armed: noop, started: noop, finished: noop }

export const MAX_TIMER_DELAY_MS = 24 * 60 * 60 * 1000
const SUSPENDED_RETRY_MS = 30_000

export class JobScheduler {
  private readonly entries = new Map<string, JobEntry>()
  private readonly taskStates = new Map<string, TaskLiveState>()
  private started = false

  constructor(
    private readonly deps: {
      getHandle: () => DatabaseHandle
      settings: SettingsReader
      storage: StorageRegistry
      rateLimits: RateLimiterRegistry
      runtime?: import('@kobato/server/infra/runtime').AppRuntime
      getRuntime?: () => import('@kobato/server/infra/runtime').AppRuntime
      history?: JobHistorySink
    },
  ) {}

  register(definition: JobDefinition): JobHandle {
    const existing = this.entries.get(definition.name)
    existing?.instance?.stop()
    const entry: JobEntry = { definition, instance: undefined }
    this.entries.set(definition.name, entry)
    if (this.started) {
      this.arm(entry)
    }
    return {
      reschedule: () => this.reschedule(definition.name),
      stop: () => this.disarm(definition.name),
    }
  }

  registerAll(definitions: readonly JobDefinition[]): void {
    for (const def of definitions) {
      this.register(def)
    }
  }

  list(): { name: string; taskKey: TaskKey | undefined }[] {
    return [...this.entries.values()].map((entry) => ({
      name: entry.definition.name,
      taskKey: entry.definition.task?.key,
    }))
  }

  startAll(): void {
    this.started = true
    for (const entry of this.entries.values()) {
      this.arm(entry)
    }
    log.debug('background jobs started', { count: this.entries.size })
  }

  stopAll(): void {
    this.started = false
    for (const entry of this.entries.values()) {
      entry.instance?.stop()
      entry.instance = undefined
    }
  }

  stop(name: string): void {
    this.disarm(name)
  }

  reschedule(name: string): void {
    const entry = this.entries.get(name)
    if (entry !== undefined) {
      this.arm(entry)
    }
  }

  async runNow(name: string): Promise<void> {
    const entry = this.entries.get(name)
    if (entry === undefined) {
      throw new Error(`unknown job '${name}'`)
    }
    await this.execute(entry.definition)
  }

  taskState(taskKey: string): TaskLiveState | null {
    const state = this.taskStates.get(taskKey)
    return state === undefined ? null : { ...state }
  }

  clearTaskStates(): void {
    this.taskStates.clear()
  }

  private resolveRuntime(): import('@kobato/server/infra/runtime').AppRuntime {
    const rt = this.deps.getRuntime ? this.deps.getRuntime() : this.deps.runtime
    if (rt === undefined) {
      throw new Error('JobRunContext requires an AppRuntime instance')
    }
    return rt
  }

  private context(): JobRunContext {
    const handle = this.deps.getHandle()
    return {
      runtime: this.resolveRuntime(),
      db: handle.db,
      handle,
      settings: this.deps.settings,
      storage: this.deps.storage,
      rateLimits: this.deps.rateLimits,
      jobs: this,
    }
  }

  private trackerFor(taskKey: string) {
    const existing = this.taskStates.get(taskKey)
    const state = existing ?? { suspended: false, nextRunAt: null, running: false }
    if (existing === undefined) {
      this.taskStates.set(taskKey, state)
    }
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

  private async execute(definition: JobDefinition): Promise<void> {
    const ctx = this.context()
    const task = definition.task
    const run = async () => {
      if (task?.recordHistory !== true || this.deps.history === undefined) {
        await definition.run(ctx)
        return
      }
      const runId = this.deps.history.start(task.key, 'scheduled')
      try {
        await definition.run(ctx)
        this.deps.history.finish(runId, 'success')
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        try {
          this.deps.history.finish(runId, 'failed', message)
        } catch (historyErr) {
          log.error('job history recording failed', { taskKey: task.key, err: String(historyErr) })
        }
        throw error
      }
    }
    if (isTraceActive()) {
      const attributes =
        task === undefined ? { 'job.name': definition.name } : { 'job.name': definition.name, 'job.task_key': task.key }
      await withSpanAsync('job.run', { attributes }, async (span) => {
        await run()
        span.setStatus('ok')
      })
    } else {
      await run()
    }
  }

  private arm(entry: JobEntry): void {
    entry.instance ??= this.createTimerJob(entry.definition)
    entry.instance.reschedule()
  }

  private disarm(name: string): void {
    const entry = this.entries.get(name)
    if (entry !== undefined) {
      entry.instance?.stop()
      entry.instance = undefined
    }
  }

  private createTimerJob(definition: JobDefinition): JobHandle {
    const jobLog = getLogger(definition.name)
    let timer: NodeJS.Timeout | null = null
    let stopped = false
    const track = definition.task === undefined ? noopTracker : this.trackerFor(definition.task.key)

    const job: JobHandle = {
      reschedule: () => {
        stopped = false
        if (timer !== null) {
          clearTimeout(timer)
          timer = null
        }
        let delayMs: number | null
        try {
          delayMs = definition.nextDelayMs(this.context())
        } catch (error) {
          jobLog.error('scheduled job failed to compute its next run', { err: String(error) })
          delayMs = SUSPENDED_RETRY_MS
        }
        const bounded =
          delayMs === null || delayMs > MAX_TIMER_DELAY_MS
            ? delayMs === null
              ? SUSPENDED_RETRY_MS
              : MAX_TIMER_DELAY_MS
            : delayMs
        if (delayMs === null) {
          track.suspended()
        } else if (delayMs <= MAX_TIMER_DELAY_MS) {
          track.armed(delayMs)
        }
        timer = setTimeout(() => {
          if (delayMs === null || delayMs > MAX_TIMER_DELAY_MS) {
            job.reschedule()
            return
          }
          void (async () => {
            track.started()
            try {
              await this.execute(definition)
            } catch (error) {
              jobLog.error('scheduled job run failed', { err: String(error) })
            } finally {
              track.finished()
              if (!stopped) {
                job.reschedule()
              }
            }
          })()
        }, bounded)
        timer.unref()
      },
      stop: () => {
        stopped = true
        if (timer !== null) {
          clearTimeout(timer)
          timer = null
        }
      },
    }
    return job
  }
}
