import type { UpdateJobStatus } from '@kobato/api/contracts/admin/update'
import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { AppLocale } from '@kobato/api/floor/i18n/locales'

import { DEFAULT_LOCALE } from '@kobato/api/floor/i18n/locales'
import { runSelfUpdate } from '@kobato/server/domains/update/pipeline'
import { managedInstall } from '@kobato/server/infra/distribution/release-store'
import { managedServices, respawnArgs, restartManagedServices } from '@kobato/server/infra/distribution/restart'
import { carriesErrorMessageDescriptor, descriptorFor } from '@kobato/server/infra/http/error-descriptor'
import { DomainError } from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import { closeHttpServer, requestShutdown, restartServer } from '@kobato/server/infra/lifecycle'
import { getLogger } from '@kobato/server/infra/logger'
import { spawn } from 'node:child_process'

const log = getLogger('update.job')

let current: UpdateJobStatus = { state: 'idle' }
let currentErrorDescriptor: ErrorMessageDescriptor | undefined

function errorDescriptorOf(err: unknown): ErrorMessageDescriptor | undefined {
  return carriesErrorMessageDescriptor(err) ? err.descriptor : undefined
}

function isBusy(): boolean {
  return current.state !== 'idle' && current.state !== 'failed'
}

export function getUpdateJobStatus(locale: AppLocale = DEFAULT_LOCALE): UpdateJobStatus {
  if (current.state !== 'failed' || currentErrorDescriptor === undefined) {
    return current
  }
  const { messageKey, params } = currentErrorDescriptor
  return { ...current, error: createServerTranslator(locale).format(messageKey, params) }
}

function scheduleSelfRestart(respawn: readonly string[]): void {
  void (async () => {
    await closeHttpServer(8_000)
    const recover = async (err: unknown): Promise<void> => {
      const message = err instanceof Error ? err.message : String(err)
      log.error('self-update respawn failed; restoring the listener', { err: message })
      try {
        await restartServer()
      } catch (restartErr) {
        log.error('self-update listener restore failed', {
          err: restartErr instanceof Error ? restartErr.message : String(restartErr),
        })
      }
      currentErrorDescriptor = undefined
      current = { ...current, state: 'failed', error: message }
    }
    const services = managedServices()
    if (services.length > 0) {
      if (await restartManagedServices(services)) {
        log.info('self-update activated the new release; restarting through systemd', { services })
      } else {
        log.warn('systemd refused the restart; exiting so the unit restarts the service on the new release', {
          services,
        })
      }
      requestShutdown('self-update restart')
      return
    }
    try {
      const child = spawn(process.execPath, [...respawn], {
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
    requestShutdown('self-update restart')
  })()
}

export interface StartUpdateJobOptions {
  restart?: (respawn: readonly string[]) => void
  assetsBaseUrl?: string
}

export function startUpdateJob(tagName: string, options: StartUpdateJobOptions = {}): void {
  if (isBusy()) {
    throw new DomainError('CONFLICT', descriptorFor('update.error.jobRunning'))
  }
  currentErrorDescriptor = undefined
  current = { state: 'downloading', targetVersion: tagName }
  const respawn = respawnArgs({ store: managedInstall()?.store ?? null })
  const restart = options.restart ?? scheduleSelfRestart

  void (async () => {
    try {
      await runSelfUpdate({
        tagName,
        assetsBaseUrl: options.assetsBaseUrl,
        onState: (state) => {
          current = { ...current, state }
        },
      })
      current = { ...current, state: 'restarting' }
      restart(respawn)
    } catch (err) {
      log.error('self-update failed', {
        targetVersion: tagName,
        err: err instanceof Error ? err.message : String(err),
      })
      currentErrorDescriptor = errorDescriptorOf(err)
      current = {
        state: 'failed',
        error: err instanceof Error ? err.message : String(err),
        targetVersion: tagName,
      }
    }
  })()
}
