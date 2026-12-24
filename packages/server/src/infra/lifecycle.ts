import type { ServerType } from '@hono/node-server'
import type { Database } from '@kobato/db/sqlite/database'
import type { Hono } from 'hono'

import { onDevHostDispose } from '@kobato/server/infra/dev-host-state'
import { deleteGlobalSlot, getGlobalSlot, setGlobalSlot } from '@kobato/server/infra/global-slot'
import { listenHono } from '@kobato/server/infra/http/listener'
import { getLogger } from '@kobato/server/infra/logger'
import { registerProductStateReset } from '@kobato/server/infra/test-state'
import { Server as NodeHttpServer } from 'node:http'

const log = getLogger('lifecycle')

const DEFAULT_CLOSE_TIMEOUT_MS = 30_000

export type ServerPhase = 'booting' | 'running' | 'restarting' | 'failed' | 'shutting-down'

interface ShutdownHook {
  fn: () => Promise<void>
  priority: number
}

export interface RestartReplayStep {
  readonly name: string
  readonly run: (db: Database) => Promise<void> | void
}

export interface RestartInputs {
  app: Hono<any>
  getDb: () => Database
  refreshSettings: (db: Database) => Promise<unknown>
  replaySteps: readonly RestartReplayStep[]
}

export interface LifecycleContainer {
  serverPhase: ServerPhase
  httpServer: ServerType | null
  hooks: ShutdownHook[]
  restartInputs: RestartInputs | null
  restartPromise: Promise<void> | null
}

const LIFECYCLE_LISTENER_OWNER_SLOT = Symbol.for('kobato.server.lifecycle-listener-owner')

const container: LifecycleContainer = {
  serverPhase: 'booting',
  httpServer: null,
  hooks: [],
  restartInputs: null,
  restartPromise: null,
}

interface ProcessListenerOwner {
  detach: () => void
}

function isProcessListenerOwner(value: unknown): value is ProcessListenerOwner {
  return typeof value === 'object' && value !== null && 'detach' in value && typeof value.detach === 'function'
}

function processListenerOwner(): ProcessListenerOwner | undefined {
  const candidate: unknown = getGlobalSlot(LIFECYCLE_LISTENER_OWNER_SLOT)
  return isProcessListenerOwner(candidate) ? candidate : undefined
}

function detachProcessListeners(): void {
  processListenerOwner()?.detach()
  if (processListenerOwner() === undefined) {
    deleteGlobalSlot(LIFECYCLE_LISTENER_OWNER_SLOT)
  }
}

export function __getLifecycleContainer(): LifecycleContainer {
  return container
}

export function setHttpServer(server: ServerType): void {
  container.httpServer = server
}

export async function closeHttpServer(timeoutMs = DEFAULT_CLOSE_TIMEOUT_MS): Promise<void> {
  if (!container.httpServer || !(container.httpServer instanceof NodeHttpServer)) {
    return
  }
  const nodeServer = container.httpServer
  container.httpServer = null
  nodeServer.closeIdleConnections?.()

  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      log.warn('HTTP server close timed out; forcing remaining connections closed', { timeoutMs })
      nodeServer.closeAllConnections?.()
    }, timeoutMs)

    nodeServer.close((err) => {
      clearTimeout(timer)
      if (err) {
        log.warn('HTTP server close error', { err: String(err) })
      }
      resolve()
    })
  })
}

export function registerShutdownHook(hook: () => Promise<void>, priority = 0): void {
  if (container.serverPhase === 'shutting-down') {
    log.warn('Shutdown hook registered after shutdown started; ignoring')
    return
  }
  container.hooks.push({ fn: hook, priority })
  container.hooks.sort((a, b) => b.priority - a.priority)
}

export function unregisterShutdownHook(hook: () => Promise<void>): void {
  const index = container.hooks.findIndex((entry) => entry.fn === hook)
  if (index !== -1) {
    container.hooks.splice(index, 1)
  }
}

export function requestShutdown(reason: string): void {
  if (container.serverPhase === 'shutting-down') {
    return
  }
  setServerPhase('shutting-down')
  log.info('Shutdown requested', { reason })
  void performShutdown(reason)
}

async function performShutdown(reason: string): Promise<void> {
  const forceExit = setTimeout(() => {
    log.warn('Graceful shutdown timed out, forcing exit')
    process.exit(1)
  }, 10_000)
  forceExit.unref()

  await closeHttpServer(8_000)

  for (const { fn } of container.hooks) {
    try {
      await fn()
    } catch (err) {
      log.warn('Shutdown hook failed', { err: String(err) })
    }
  }

  clearTimeout(forceExit)
  log.info('Graceful shutdown complete', { reason })
  process.exit(0)
}

export function handleUnhandledRejection(error: unknown): void {
  log.error('Unhandled promise rejection', { err: error instanceof Error ? error.message : String(error) })
}

export function installProcessLifecycleListeners(): void {
  detachProcessListeners()
  const signalHandlers: Array<[NodeJS.Signals, () => void]> = [
    ['SIGTERM', () => requestShutdown('SIGTERM')],
    ['SIGINT', () => requestShutdown('SIGINT')],
    ['SIGHUP', () => requestShutdown('SIGHUP')],
    ['SIGBREAK', () => requestShutdown('SIGBREAK')],
  ]
  const detach = () => {
    for (const [signal, handler] of signalHandlers) {
      process.removeListener(signal, handler)
    }
    process.removeListener('unhandledRejection', handleUnhandledRejection)
  }
  for (const [signal, handler] of signalHandlers) {
    process.once(signal, handler)
  }
  process.on('unhandledRejection', handleUnhandledRejection)
  const owner: ProcessListenerOwner = {
    detach: () => {
      if (processListenerOwner() === owner) {
        deleteGlobalSlot(LIFECYCLE_LISTENER_OWNER_SLOT)
      }
      detach()
    },
  }
  setGlobalSlot(LIFECYCLE_LISTENER_OWNER_SLOT, owner)
}

onDevHostDispose('infra/lifecycle', detachProcessListeners)

export function __clearProcessLifecycleListenersForTests(): void {
  detachProcessListeners()
}

registerProductStateReset(__clearProcessLifecycleListenersForTests)

export function getServerPhase(): ServerPhase {
  return container.serverPhase
}

const VALID_TRANSITIONS: Record<ServerPhase, readonly ServerPhase[]> = {
  booting: ['running', 'restarting', 'failed', 'shutting-down'],
  running: ['restarting', 'shutting-down'],
  restarting: ['running', 'failed', 'shutting-down'],
  failed: ['restarting', 'shutting-down'],
  'shutting-down': [],
}

export function setServerPhase(newPhase: ServerPhase): void {
  if (newPhase === container.serverPhase) {
    return
  }
  const allowed = VALID_TRANSITIONS[container.serverPhase]
  if (!allowed.includes(newPhase)) {
    log.warn('Invalid phase transition', { from: container.serverPhase, to: newPhase })
    return
  }
  container.serverPhase = newPhase
  log.info('Server phase changed', { phase: newPhase })
}

export function configureRestart(inputs: RestartInputs): void {
  container.restartInputs = inputs
}

export async function restartServer(): Promise<void> {
  if (container.serverPhase === 'shutting-down') {
    log.warn('Restart requested during shutdown; ignoring')
    return
  }
  const inputs = container.restartInputs
  if (!inputs) {
    return
  }
  if (container.restartPromise) {
    return container.restartPromise
  }

  const queued = (async () => {
    const restartLog = log.child({ component: 'restart' })
    restartLog.info('Graceful restart started')
    setServerPhase('restarting')

    try {
      await closeHttpServer()

      const newServer = listenHono({
        app: inputs.app,
        onListening: (info) => {
          restartLog.info('Server restarted', { port: info.port })
        },
      })
      setHttpServer(newServer)

      let refreshed = true
      try {
        await inputs.refreshSettings(inputs.getDb())
      } catch (err) {
        refreshed = false
        restartLog.warn('refreshBlogSettings failed during restart; continuing', {
          err: err instanceof Error ? err.message : String(err),
        })
      }

      if (refreshed) {
        for (const step of inputs.replaySteps) {
          try {
            await step.run(inputs.getDb())
          } catch (err) {
            restartLog.warn('restart replay step failed', {
              step: step.name,
              err: err instanceof Error ? err.message : String(err),
            })
          }
        }
      }

      setServerPhase('running')
      restartLog.info('Graceful restart complete')
    } catch (err) {
      restartLog.error('Graceful restart failed', {
        err: err instanceof Error ? err.message : String(err),
      })
      setServerPhase('failed')
      throw err
    }
  })()

  container.restartPromise = queued

  queued
    .finally(() => {
      container.restartPromise = null
    })
    .catch(() => undefined)

  return queued
}
