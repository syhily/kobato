import type { ServerType } from '@hono/node-server'
import type { AddressInfo } from 'node:net'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { Server as NodeHttpServer } from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const serveMock = vi.fn<(typeof import('@hono/node-server'))['serve']>()

vi.mock('@hono/node-server', () => ({
  serve: (...args: Parameters<typeof serveMock>) => serveMock(...args),
}))

const {
  __getLifecycleContainer: getContainer,
  setHttpServer,
  closeHttpServer,
  registerShutdownHook,
  requestShutdown,
  getServerPhase,
  setServerPhase,
  setRestartApp,
  setRestartGetDb,
  setRestartRefreshSettings,
  restartServer,
  handleUnhandledRejection,
} = await import('@kobato/server/infra/lifecycle')
const { __logCaptureForTests: logCapture, __clearLogCaptureForTests: clearLogCapture } =
  await import('@kobato/server/infra/logger')

describe('lifecycle', () => {
  beforeEach(() => {
    const c = getContainer()
    c.serverPhase = 'booting'
    c.hooks = []
    c.httpServer = null
    c.currentApp = null
    c.restartPromise = null
    c.refreshSettingsFn = null
    c.getDbFn = null
    vi.clearAllMocks()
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

  it('sets DI references', () => {
    const app = unsafeCast<Parameters<typeof setRestartApp>[0]>({ fetch: vi.fn() })
    const db = { id: 'db' }
    const getDb = unsafeCast<Parameters<typeof setRestartGetDb>[0]>(vi.fn(() => db))
    const refresh = vi.fn()
    setRestartApp(app)
    setRestartGetDb(getDb)
    setRestartRefreshSettings(refresh)
    expect(getContainer().currentApp).toBe(app)
    expect(getContainer().getDbFn).toBe(getDb)
    expect(getContainer().refreshSettingsFn).toBe(refresh)
  })

  it('closes an http server and resolves when callback fires', async () => {
    const closeFn = vi.fn((cb: (err?: Error) => void) => cb())
    const closeIdleConnections = vi.fn()
    const closeAllConnections = vi.fn()
    const fakeServer = unsafeCast<ServerType>(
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
    const fakeServer = unsafeCast<ServerType>(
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
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => unsafeCast<never>(undefined))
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

  it('restarts the server when an app is available', async () => {
    const fakeServer = unsafeCast<ServerType>({ close: vi.fn((cb: (err?: Error) => void) => cb()) })
    const app = unsafeCast<Parameters<typeof setRestartApp>[0]>({ fetch: { bind: vi.fn(() => vi.fn()) } })
    setRestartApp(app)
    setHttpServer(fakeServer)
    const info = unsafeCast<AddressInfo>({ address: '127.0.0.1', family: 'IPv4', port: 3000 })
    serveMock.mockImplementation((_options, listeningListener) => {
      listeningListener?.(info)
      return unsafeCast<ServerType>({ close: vi.fn() })
    })
    await restartServer()
    expect(getServerPhase()).toBe('running')
  })

  it('returns early from restart when shutting down', async () => {
    getContainer().serverPhase = 'shutting-down'
    await expect(restartServer()).resolves.toBeUndefined()
  })

  it('returns early from restart when no app is registered', async () => {
    await expect(restartServer()).resolves.toBeUndefined()
  })

  it('does not request shutdown twice', async () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => unsafeCast<never>(undefined))
    requestShutdown('first')
    requestShutdown('second')
    expect(getServerPhase()).toBe('shutting-down')
    await new Promise((resolve) => setImmediate(resolve))
    expect(exitSpy).toHaveBeenCalledOnce()
    expect(exitSpy).toHaveBeenCalledWith(0)
    exitSpy.mockRestore()
  })

  it('runs refresh settings during restart and continues on failure', async () => {
    const fakeServer = unsafeCast<ServerType>({ close: vi.fn((cb: (err?: Error) => void) => cb()) })
    const app = unsafeCast<Parameters<typeof setRestartApp>[0]>({ fetch: { bind: vi.fn(() => vi.fn()) } })
    const refresh = vi.fn().mockRejectedValue(new Error('refresh failed'))
    const db = { id: 'db' }
    setRestartApp(app)
    setRestartGetDb(unsafeCast<Parameters<typeof setRestartGetDb>[0]>(vi.fn(() => db)))
    setRestartRefreshSettings(refresh)
    setHttpServer(fakeServer)
    serveMock.mockImplementation(() => unsafeCast<ServerType>({ close: vi.fn() }))
    await restartServer()
    expect(refresh).toHaveBeenCalledWith(db)
    expect(getServerPhase()).toBe('running')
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
})
