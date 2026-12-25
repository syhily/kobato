import type { ServerType } from '@hono/node-server'
import type { RestartInputs } from '@kobato/server/infra/lifecycle'
import type { AddressInfo } from 'node:net'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { drizzle } from 'drizzle-orm/node-sqlite'
import { Server as NodeHttpServer } from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const serveMock = vi.fn<(typeof import('@hono/node-server'))['serve']>()

vi.mock('@hono/node-server', () => ({
  serve: (...args: Parameters<typeof serveMock>) => serveMock(...args),
}))

const {
  getLifecycleContainer: getContainer,
  setHttpServer,
  closeHttpServer,
  registerShutdownHook,
  requestShutdown,
  getServerPhase,
  setServerPhase,
  configureRestart,
  restartServer,
  handleUnhandledRejection,
} = await import('@kobato/server/infra/lifecycle')
const { capturedLogs: logCapture, clearCapturedLogs: clearLogCapture } = await import('@kobato/server/infra/logger')

function fakeNodeServer(onClose: () => void): NodeHttpServer {
  const server = new NodeHttpServer()
  Object.assign(server, {
    close: (cb: (err?: Error) => void) => {
      onClose()
      cb()
    },
    closeIdleConnections: vi.fn(),
  })
  return server
}

function mockRestartListen(onListening: (info: AddressInfo) => void): ServerType {
  const listeningServer = testFixture<ServerType>({ close: vi.fn() })
  serveMock(
    {
      fetch: () => new Response('ok'),
      port: 3000,
      hostname: '127.0.0.1',
      overrideGlobalObjects: false,
      serverOptions: { headersTimeout: 20_000, requestTimeout: 0, connectionsCheckingInterval: 10_000 },
    },
    () => onListening({ address: '127.0.0.1', family: 'IPv4', port: 3000 }),
  )
  return listeningServer
}

function restartInputs(): RestartInputs {
  return {
    listen: (onListening) => mockRestartListen(onListening),
    getDb: () => drizzle.mock(),
    refreshSettings: vi.fn(() => Promise.resolve(undefined)),
    replaySteps: [],
  }
}

describe('lifecycle', () => {
  beforeEach(() => {
    const c = getContainer()
    c.serverPhase = 'booting'
    c.hooks = []
    c.httpServer = null
    c.restartInputs = null
    c.restartPromise = null
    vi.clearAllMocks()
  })

  it('a restart without configured inputs is a no-op', async () => {
    setServerPhase('running')
    await expect(restartServer()).resolves.toBeUndefined()
    expect(getServerPhase()).toBe('running')
    expect(serveMock).not.toHaveBeenCalled()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts in booting phase', () => {
    expect(getServerPhase()).toBe('booting')
  })

  it('transitions between valid phases', () => {
    setServerPhase('running')
    expect(getServerPhase()).toBe('running')
    setServerPhase('restarting')
    expect(getServerPhase()).toBe('restarting')
    setServerPhase('running')
    expect(getServerPhase()).toBe('running')
  })

  it('ignores same phase and invalid transitions', () => {
    setServerPhase('booting')
    expect(getServerPhase()).toBe('booting')
    setServerPhase('running')
    setServerPhase('booting')
    expect(getServerPhase()).toBe('running')
  })

  it('registers and sorts shutdown hooks by priority', () => {
    const calls: number[] = []
    registerShutdownHook(async () => {
      calls.push(0)
    }, 0)
    registerShutdownHook(async () => {
      calls.push(100)
    }, 100)
    registerShutdownHook(async () => {
      calls.push(50)
    }, 50)
    expect(getContainer().hooks.map((h) => h.priority)).toEqual([100, 50, 0])
  })

  it('ignores shutdown hooks after shutdown started', () => {
    getContainer().serverPhase = 'shutting-down'
    const fn = vi.fn()
    registerShutdownHook(fn)
    expect(fn).not.toHaveBeenCalled()
    expect(getContainer().hooks).toHaveLength(0)
  })

  it('stores the restart inputs as one record set once', () => {
    const inputs = restartInputs()
    configureRestart(inputs)
    expect(getContainer().restartInputs).toBe(inputs)
  })

  it('closes an http server and resolves when callback fires', async () => {
    const closeFn = vi.fn((cb: (err?: Error) => void) => cb())
    const closeIdleConnections = vi.fn()
    const closeAllConnections = vi.fn()
    const fakeServer = testFixture<ServerType>(
      Object.assign(Object.create(NodeHttpServer.prototype), {
        close: closeFn,
        closeIdleConnections,
        closeAllConnections,
      }),
    )
    setHttpServer(fakeServer)
    await closeHttpServer()
    expect(closeIdleConnections).toHaveBeenCalled()
    expect(closeFn).toHaveBeenCalled()
  })

  it('skips close when http server is missing or not a Node server', async () => {
    await expect(closeHttpServer()).resolves.toBeUndefined()
  })

  it('detaches the server on close so a second close is a no-op', async () => {
    const closeFn = vi.fn((cb: (err?: Error) => void) => cb())
    const fakeServer = testFixture<ServerType>(
      Object.assign(Object.create(NodeHttpServer.prototype), { close: closeFn }),
    )
    setHttpServer(fakeServer)
    await closeHttpServer()
    expect(getContainer().httpServer).toBeNull()
    await closeHttpServer()
    expect(closeFn).toHaveBeenCalledOnce()
  })

  it('requests shutdown and runs hooks', async () => {
    vi.useFakeTimers()
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => testFixture<never>(undefined))
    const hook = vi.fn().mockResolvedValue(undefined)
    registerShutdownHook(hook, 100)
    requestShutdown('test')
    await vi.advanceTimersByTimeAsync(5)
    expect(getServerPhase()).toBe('shutting-down')
    expect(hook).toHaveBeenCalled()
    expect(exitSpy).toHaveBeenCalledWith(0)
    exitSpy.mockRestore()
    vi.useRealTimers()
  })

  it('restarts the server through the configured inputs in order', async () => {
    const order: string[] = []
    const fakeServer = fakeNodeServer(() => {
      order.push('close')
    })
    const listen: RestartInputs['listen'] = (onListening) => {
      order.push('listen')
      return mockRestartListen(onListening)
    }
    const db = drizzle.mock()
    const refresh = vi.fn(() => {
      order.push('refresh')
      return Promise.resolve(undefined)
    })
    configureRestart({ listen, getDb: () => db, refreshSettings: refresh, replaySteps: [] })
    setHttpServer(testFixture<ServerType>(fakeServer))
    const info = testFixture<AddressInfo>({ address: '127.0.0.1', family: 'IPv4', port: 3000 })
    serveMock.mockImplementation((_options, listeningListener) => {
      listeningListener?.(info)
      return testFixture<ServerType>({ close: vi.fn() })
    })
    setServerPhase('running')
    await restartServer()
    expect(order).toEqual(['close', 'listen', 'refresh'])
    expect(refresh).toHaveBeenCalledWith(db)
    expect(getServerPhase()).toBe('running')
    expect(getContainer().httpServer).not.toBe(fakeServer)
  })

  it('returns early from restart when shutting down, whatever is configured', async () => {
    configureRestart(restartInputs())
    getContainer().serverPhase = 'shutting-down'
    await expect(restartServer()).resolves.toBeUndefined()
    expect(serveMock).not.toHaveBeenCalled()
  })

  it('does not request shutdown twice', async () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => testFixture<never>(undefined))
    requestShutdown('first')
    requestShutdown('second')
    expect(getServerPhase()).toBe('shutting-down')
    await new Promise((resolve) => setImmediate(resolve))
    expect(exitSpy).toHaveBeenCalledOnce()
    expect(exitSpy).toHaveBeenCalledWith(0)
    exitSpy.mockRestore()
  })

  it('runs refresh settings during restart and continues on failure', async () => {
    const fakeServer = testFixture<ServerType>({ close: vi.fn((cb: (err?: Error) => void) => cb()) })
    const refresh = vi.fn().mockRejectedValue(new Error('refresh failed'))
    const db = drizzle.mock()
    configureRestart({ ...restartInputs(), getDb: () => db, refreshSettings: refresh, replaySteps: [] })
    setHttpServer(fakeServer)
    serveMock.mockImplementation(() => testFixture<ServerType>({ close: vi.fn() }))
    setServerPhase('running')
    await restartServer()
    expect(refresh).toHaveBeenCalledWith(db)
    expect(getServerPhase()).toBe('running')
  })

  it('coalesces concurrent restarts into one close and one listen', async () => {
    let closed = 0
    setHttpServer(
      testFixture<ServerType>(
        fakeNodeServer(() => {
          closed += 1
        }),
      ),
    )
    const inputs = restartInputs()
    configureRestart(inputs)
    serveMock.mockImplementation(() => testFixture<ServerType>({ close: vi.fn() }))
    setServerPhase('running')
    await Promise.all([restartServer(), restartServer()])
    expect(closed).toBe(1)
    expect(serveMock).toHaveBeenCalledOnce()
  })

  it('logs unhandled rejections loudly instead of crashing', () => {
    clearLogCapture()
    handleUnhandledRejection(new Error('comments query failed'))

    const entries = logCapture().filter((e) => e.scope === 'lifecycle' && e.msg === 'Unhandled promise rejection')
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ level: 'error', ctx: { err: 'comments query failed' } })
  })

  it('stringifies non-Error rejection reasons', () => {
    clearLogCapture()
    handleUnhandledRejection('plain rejection')

    const entries = logCapture().filter((e) => e.scope === 'lifecycle' && e.msg === 'Unhandled promise rejection')
    expect(entries).toHaveLength(1)
    expect(entries[0].ctx).toMatchObject({ err: 'plain rejection' })
  })

  it('keeps at most one process signal and unhandledRejection listener across module re-evaluations', async () => {
    const { installProcessLifecycleListeners } = await import('@kobato/server/infra/lifecycle')
    installProcessLifecycleListeners()
    let activeHandler = handleUnhandledRejection
    for (let i = 0; i < 12; i += 1) {
      vi.resetModules()
      const reloaded = await import('@kobato/server/infra/lifecycle')
      reloaded.installProcessLifecycleListeners()
      activeHandler = reloaded.handleUnhandledRejection
    }

    for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP', 'SIGBREAK'] as const) {
      expect(process.listenerCount(signal)).toBe(1)
    }
    const listeners = process.listeners('unhandledRejection')
    expect(listeners.filter((listener) => listener === activeHandler)).toHaveLength(1)
  })

  it('runs one shutdown flow with the active module’s hooks when a signal fires after module re-evaluation', async () => {
    vi.useFakeTimers()
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => testFixture<never>(undefined))
    const { installProcessLifecycleListeners } = await import('@kobato/server/infra/lifecycle')
    installProcessLifecycleListeners()
    const staleHook = vi.fn().mockResolvedValue(undefined)
    registerShutdownHook(staleHook, 100)

    vi.resetModules()
    const reloaded = await import('@kobato/server/infra/lifecycle')
    reloaded.installProcessLifecycleListeners()
    reloaded.getLifecycleContainer().serverPhase = 'running'
    const activeHook = vi.fn().mockResolvedValue(undefined)
    reloaded.registerShutdownHook(activeHook, 100)

    process.emit('SIGTERM', 'SIGTERM')
    await vi.advanceTimersByTimeAsync(5)

    expect(reloaded.getServerPhase()).toBe('shutting-down')
    expect(activeHook).toHaveBeenCalledTimes(1)
    expect(staleHook).not.toHaveBeenCalled()
    expect(exitSpy).toHaveBeenCalledTimes(1)
    expect(exitSpy).toHaveBeenCalledWith(0)

    exitSpy.mockRestore()
    reloaded.detachLifecycleProcessListeners()
    getContainer().serverPhase = 'booting'
    vi.useRealTimers()
  })
})
