import type { Database } from '@kobato/db/sqlite/database'

import { getLogger } from '@kobato/server/infra/logger'
import { defineSharedInstance, sharedInstance } from '@kobato/server/infra/shared-instance'

export type RestorePhase = 'idle' | 'draining' | 'restoring' | 'completed' | 'failed'

export interface RestoreJobStatus {
  phase: RestorePhase
  startedAt: string
  error?: string
  configApplied?: boolean
}

export interface RestoreMachineDeps {
  drain(): Promise<void> | void
  prepareForSwap(): Promise<void> | void
  reopenAfterSwap(): Promise<Database>
  complete(success: boolean, error?: Error): Promise<void>
}

export interface RestoreJobInput {
  restoreFn: () => Promise<RestoreChainResult>
  afterReopenFn?: (db: Database) => Promise<void>
  onFailureFn?: () => Promise<void> | void
}

export type RestoreChainResult = { configApplied?: boolean } | undefined

const log = getLogger('backup.restore-machine')

export class RestoreMachine {
  private deps: RestoreMachineDeps | null = null
  private current: RestoreJobStatus | null = null
  private last: RestoreJobStatus | null = null

  wire(deps: RestoreMachineDeps): void {
    this.deps = deps
  }

  reset(): void {
    this.deps = null
    this.current = null
    this.last = null
  }

  tryBegin(): boolean {
    if (this.deps === null) {
      throw new Error('restore machine used before wireRestoreMachine')
    }
    if (this.current !== null) {
      return false
    }
    this.current = { phase: 'draining', startedAt: new Date().toISOString() }
    return true
  }

  abortClaim(): void {
    if (this.current?.phase === 'draining') {
      this.current = null
    }
  }

  async withClaim(prepare: () => Promise<RestoreJobInput | null>): Promise<'busy' | 'declined' | 'started'> {
    if (!this.tryBegin()) {
      return 'busy'
    }
    let job: RestoreJobInput | null
    try {
      job = await prepare()
    } catch (error) {
      this.abortClaim()
      throw error
    }
    if (job === null) {
      this.abortClaim()
      return 'declined'
    }
    this.startJob(job.restoreFn, job.afterReopenFn, job.onFailureFn)
    return 'started'
  }

  peekPhase(): RestoreJobStatus {
    if (this.current !== null) {
      return this.current
    }
    if (this.last !== null) {
      return this.last
    }
    return { phase: 'idle', startedAt: '' }
  }

  consumeReport(): RestoreJobStatus {
    if (this.current !== null) {
      return this.current
    }
    if (this.last !== null) {
      const report = this.last
      this.last = null
      return report
    }
    return { phase: 'idle', startedAt: '' }
  }

  startJob(
    restoreFn: () => Promise<RestoreChainResult>,
    afterReopenFn?: (db: Database) => Promise<void>,
    onFailureFn?: () => Promise<void> | void,
  ): void {
    if (this.deps === null || this.current === null) {
      log.error('startRestoreJob without a claimed slot — ignored')
      return
    }
    const machineDeps = this.deps

    const promise = (async () => {
      let success = false
      let error: Error | undefined
      let swapStarted = false
      let configApplied: boolean | undefined

      try {
        await machineDeps.drain()

        await machineDeps.prepareForSwap()
        this.setPhase('restoring')
        swapStarted = true
        const outcome = await restoreFn()
        configApplied = outcome?.configApplied

        const db = await machineDeps.reopenAfterSwap()
        await afterReopenFn?.(db)

        success = true
        log.info('Restore completed successfully')
      } catch (err) {
        error = err instanceof Error ? err : new Error(String(err))
        log.error('Restore failed', { err: error.message })
        if (!swapStarted && onFailureFn !== undefined) {
          try {
            await onFailureFn()
          } catch (cleanupErr) {
            log.warn('Restore failure cleanup failed', {
              err: cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr),
            })
          }
        }
      }

      try {
        await machineDeps.complete(success, error)
      } catch (err) {
        log.error('Restore completion handler failed', {
          err: err instanceof Error ? err.message : String(err),
        })
      }
      this.last = {
        phase: success ? 'completed' : 'failed',
        startedAt: new Date().toISOString(),
        error: error?.message,
        configApplied,
      }
      this.current = null
    })()

    promise.catch((err) => {
      log.error('Restore machine crashed', {
        err: err instanceof Error ? err.message : String(err),
      })
      this.last = { phase: 'failed', startedAt: new Date().toISOString(), error: String(err) }
      this.current = null
    })
  }

  private setPhase(phase: RestorePhase, error?: string): void {
    if (this.current === null) {
      return
    }
    this.current = { phase, startedAt: new Date().toISOString(), error }
    log.info('Restore state changed', { phase, err: error })
  }
}

const defaultMachineKey = defineSharedInstance<RestoreMachine>('domains/backup.restore-machine')
const defaultMachine = sharedInstance(defaultMachineKey, () => new RestoreMachine())

export function wireRestoreMachine(d: RestoreMachineDeps): void {
  defaultMachine.wire(d)
}

export function resetRestoreMachine(): void {
  defaultMachine.reset()
}

export function tryBeginRestore(): boolean {
  return defaultMachine.tryBegin()
}

export function abortRestoreClaim(): void {
  defaultMachine.abortClaim()
}

export function withRestoreClaim(
  prepare: () => Promise<RestoreJobInput | null>,
): Promise<'busy' | 'declined' | 'started'> {
  return defaultMachine.withClaim(prepare)
}

export function peekRestoreJobPhase(): RestoreJobStatus {
  return defaultMachine.peekPhase()
}

export function consumeRestoreJobReport(): RestoreJobStatus {
  return defaultMachine.consumeReport()
}

export function startRestoreJob(
  restoreFn: () => Promise<RestoreChainResult>,
  afterReopenFn?: (db: Database) => Promise<void>,
  onFailureFn?: () => Promise<void> | void,
): void {
  defaultMachine.startJob(restoreFn, afterReopenFn, onFailureFn)
}
