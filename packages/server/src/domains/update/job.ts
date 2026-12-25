import type { UpdateJobStatus } from '@kobato/api/contracts/admin/update'
import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type {
  ManagedInstall as ManagedInstallInfo,
  ReleaseStore,
} from '@kobato/server/infra/distribution/release-store'

import { DEFAULT_LOCALE } from '@kobato/api/floor/i18n/locales'
import { runSelfUpdate } from '@kobato/server/domains/update/pipeline'
type PipelineRunner = (options: {
  tagName: string
  assetsBaseUrl?: string
  onState?: (state: import('@kobato/api/contracts/admin/update').UpdateJobState) => void
}) => Promise<unknown>
type SpawnLike = (
  command: string,
  args: readonly string[],
  options: { detached: boolean; stdio: 'inherit' },
) => {
  on(event: 'error', listener: (err: Error) => void): unknown
  unref(): void
  pid?: number | undefined
}

export interface UpdateJobPorts {
  runSelfUpdate: PipelineRunner
  resolveManagedInstall: () => ManagedInstallInfo | null
  respawnArgs: (input: { store: ReleaseStore | null }) => string[]
  managedServices: () => string[]
  restartManagedServices: (services: readonly string[]) => Promise<boolean>
  closeHttpServer: (timeoutMs: number) => Promise<void>
  restartServer: () => Promise<unknown>
  requestShutdown: (reason: string) => void
  spawnProcess: SpawnLike
}

export interface StartUpdateJobOptions {
  restart?: (respawn: readonly string[]) => void
  assetsBaseUrl?: string
}

import { managedInstall } from '@kobato/server/infra/distribution/release-store'
import { managedServices, respawnArgs, restartManagedServices } from '@kobato/server/infra/distribution/restart'
import { DomainError, carriesErrorMessageDescriptor, descriptorFor } from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import { closeHttpServer, requestShutdown, restartServer } from '@kobato/server/infra/lifecycle'
import { getLogger } from '@kobato/server/infra/logger'
import { spawn } from 'node:child_process'

const log = getLogger('update.job')

export const defaultUpdateJobPorts: UpdateJobPorts = {
  runSelfUpdate,
  resolveManagedInstall: () => managedInstall(),
  respawnArgs: (input) => respawnArgs(input),
  managedServices: () => managedServices(),
  restartManagedServices: (services) => restartManagedServices([...services]),
  closeHttpServer: (timeoutMs) => closeHttpServer(timeoutMs),
  restartServer: () => restartServer(),
  requestShutdown: (reason) => requestShutdown(reason),
  spawnProcess: (command, args, options) => spawn(command, [...args], options),
}

export class UpdateJob {
  private status: UpdateJobStatus = { state: 'idle' }
  private errorDescriptor: ErrorMessageDescriptor | undefined

  constructor(private readonly ports: UpdateJobPorts = defaultUpdateJobPorts) {}

  statusFor(locale: AppLocale = DEFAULT_LOCALE): UpdateJobStatus {
    if (this.status.state !== 'failed' || this.errorDescriptor === undefined) {
      return this.status
    }
    const { messageKey, params } = this.errorDescriptor
    return { ...this.status, error: createServerTranslator(locale).format(messageKey, params) }
  }

  start(tagName: string, options: StartUpdateJobOptions = {}): void {
    if (this.status.state !== 'idle' && this.status.state !== 'failed') {
      throw new DomainError('CONFLICT', descriptorFor('update.error.jobRunning'))
    }
    this.errorDescriptor = undefined
    this.status = { state: 'downloading', targetVersion: tagName }
    const respawn = this.ports.respawnArgs({ store: this.ports.resolveManagedInstall()?.store ?? null })
    const restart = options.restart ?? ((next) => this.scheduleSelfRestart(next))

    void (async () => {
      try {
        await this.ports.runSelfUpdate({
          tagName,
          assetsBaseUrl: options.assetsBaseUrl,
          onState: (state) => {
            this.status = { ...this.status, state }
          },
        })
        this.status = { ...this.status, state: 'restarting' }
        restart(respawn)
      } catch (err) {
        log.error('self-update failed', {
          targetVersion: tagName,
          err: err instanceof Error ? err.message : String(err),
        })
        this.errorDescriptor = carriesErrorMessageDescriptor(err) ? err.descriptor : undefined
        this.status = {
          state: 'failed',
          error: err instanceof Error ? err.message : String(err),
          targetVersion: tagName,
        }
      }
    })()
  }

  private scheduleSelfRestart(respawn: readonly string[]): void {
    void (async () => {
      await this.ports.closeHttpServer(8_000)
      const recover = async (err: unknown): Promise<void> => {
        const message = err instanceof Error ? err.message : String(err)
        log.error('self-update respawn failed; restoring the listener', { err: message })
        try {
          await this.ports.restartServer()
        } catch (restartErr) {
          log.error('self-update listener restore failed', {
            err: restartErr instanceof Error ? restartErr.message : String(restartErr),
          })
        }
        this.errorDescriptor = undefined
        this.status = { ...this.status, state: 'failed', error: message }
      }
      const services = this.ports.managedServices()
      if (services.length > 0) {
        if (await this.ports.restartManagedServices(services)) {
          log.info('self-update activated the new release; restarting through systemd', { services })
        } else {
          log.warn('systemd refused the restart; exiting so the unit restarts the service on the new release', {
            services,
          })
        }
        this.ports.requestShutdown('self-update restart')
        return
      }
      try {
        const child = this.ports.spawnProcess(process.execPath, [...respawn], {
          detached: true,
          stdio: 'inherit',
        })
        child.on('error', (err) => {
          void recover(err)
        })
        child.unref()
        log.info('self-update activated the new release; respawning', { pid: child.pid ?? null })
      } catch (err) {
        await recover(err)
        return
      }
      this.ports.requestShutdown('self-update restart')
    })()
  }
}

export const productionUpdateJob = new UpdateJob()
