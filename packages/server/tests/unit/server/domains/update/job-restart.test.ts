import type { ServerType } from '@hono/node-server'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { drizzle } from 'drizzle-orm/node-sqlite'
import { Server as NodeHttpServer } from 'node:http'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls = vi.hoisted(() => {
  const order: string[] = []
  return { order }
})

const childRef = vi.hoisted(() => ({
  errorListener: undefined as ((err: Error) => void) | undefined,
}))

const requestShutdown = vi.hoisted(() => vi.fn())

const serve = vi.hoisted(() => vi.fn<(...args: unknown[]) => import('@hono/node-server').ServerType>())

const realLifecycle = vi.hoisted(() => ({
  module: null as null | typeof import('@kobato/server/infra/lifecycle'),
}))

const childProcessMocks = vi.hoisted(() => ({ spawn: vi.fn() }))

const pipelineMocks = vi.hoisted(() => ({ runSelfUpdate: vi.fn() }))

const restartMocks = vi.hoisted(() => ({
  managedServices: vi.fn((): string[] => []),
  restartManagedServices: vi.fn((): Promise<boolean> => Promise.resolve(false)),
}))

vi.mock('@kobato/server/infra/lifecycle', async (importOriginal) => {
  realLifecycle.module ??= await importOriginal<typeof import('@kobato/server/infra/lifecycle')>()
  return { ...realLifecycle.module, requestShutdown }
})
vi.mock('@hono/node-server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@hono/node-server')>()
  return { ...actual, serve }
})
vi.mock('node:child_process', () => ({ spawn: childProcessMocks.spawn }))
vi.mock('@kobato/server/domains/update/pipeline', () => ({ runSelfUpdate: pipelineMocks.runSelfUpdate }))
vi.mock('@kobato/server/infra/distribution/restart', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@kobato/server/infra/distribution/restart')>()
  return {
    ...actual,
    managedServices: restartMocks.managedServices,
    restartManagedServices: restartMocks.restartManagedServices,
  }
})

const storeMocks = vi.hoisted(() => ({ managedInstall: vi.fn() }))

vi.mock('@kobato/server/infra/distribution/release-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@kobato/server/infra/distribution/release-store')>()
  return { ...actual, managedInstall: storeMocks.managedInstall }
})

const lifecycle = await import('@kobato/server/infra/lifecycle')
const container = lifecycle.getLifecycleContainer()

async function loadJob() {
  return import('@kobato/server/domains/update/job')
}

function listeningServer(): NodeHttpServer {
  const server = new NodeHttpServer()
  Object.assign(server, {
    close: (cb: (err?: Error) => void) => {
      calls.order.push('close')
      cb()
    },
    closeIdleConnections: vi.fn(),
  })
  return server
}

describe('update/job scheduleSelfRestart (default restart)', () => {
  beforeEach(() => {
    vi.resetModules()
    calls.order.length = 0
    childRef.errorListener = undefined
    pipelineMocks.runSelfUpdate.mockReset().mockResolvedValue(undefined)
    restartMocks.managedServices.mockReset().mockReturnValue([])
    restartMocks.restartManagedServices.mockReset().mockResolvedValue(false)
    storeMocks.managedInstall.mockReset().mockReturnValue(null)
    requestShutdown.mockReset().mockImplementation(() => {
      calls.order.push('shutdown')
    })
    serve.mockReset().mockImplementation(() => testFixture<ServerType>({ close: vi.fn() }))
    container.serverPhase = 'running'
    container.hooks = []
    container.restartPromise = null
    container.httpServer = listeningServer()
    container.restartInputs = {
      listen: (onListening) => serve({ fetch: () => new Response('ok') }, onListening),
      getDb: () => drizzle.mock(),
      refreshSettings: () => Promise.resolve(undefined),
      replaySteps: [],
    }
    childProcessMocks.spawn.mockReset().mockImplementation(() => {
      calls.order.push('spawn')
      return {
        unref: vi.fn(),
        pid: 4321,
        on: vi.fn((event: string, listener: (err: Error) => void) => {
          if (event === 'error') {
            childRef.errorListener = listener
          }
        }),
      }
    })
  })

  it('closes the listen socket before spawning the replacement process', async () => {
    const job = await loadJob()
    job.startUpdateJob('v9.9.9')

    await vi.waitFor(
      () => {
        expect(requestShutdown).toHaveBeenCalledOnce()
      },
      { timeout: 2_000 },
    )

    expect(calls.order).toEqual(['close', 'spawn', 'shutdown'])
    expect(container.httpServer, 'the listen socket is closed before the replacement starts').toBeNull()
    expect(serve, 'a respawn never re-binds inside this process').not.toHaveBeenCalled()
    expect(childProcessMocks.spawn).toHaveBeenCalledWith(process.execPath, process.argv.slice(1), {
      detached: true,
      stdio: 'inherit',
    })
    expect(childRef.errorListener).toBeDefined()
  })

  it('captures the respawn target before the update runs, so a respawn follows the store that existed at job start', async () => {
    const job = await loadJob()
    const store = {
      root: '/opt/kobato',
      releasesDir: '/opt/kobato/releases',
      currentLink: '/opt/kobato/current',
      previousFile: '/opt/kobato/.previous',
    }
    storeMocks.managedInstall.mockReturnValue({ store, releaseDir: '/opt/kobato/releases/kobato-1.0.0' })
    pipelineMocks.runSelfUpdate.mockImplementation(async () => {
      storeMocks.managedInstall.mockReturnValue(null)
    })
    const captured: string[][] = []

    job.startUpdateJob('v9.9.9', {
      restart: (respawn) => {
        captured.push([...respawn])
      },
    })

    await vi.waitFor(() => {
      expect(captured.length).toBe(1)
    })
    expect(captured[0]).toEqual(['/opt/kobato/current/server/cli.js', ...process.argv.slice(2)])
  })

  it('restarts through systemd instead of respawning when the unit names managed services', async () => {
    restartMocks.managedServices.mockReturnValue(['kobato.service'])
    restartMocks.restartManagedServices.mockResolvedValue(true)
    const job = await loadJob()
    job.startUpdateJob('v9.9.9')

    await vi.waitFor(
      () => {
        expect(requestShutdown).toHaveBeenCalledOnce()
      },
      { timeout: 2_000 },
    )

    expect(restartMocks.restartManagedServices).toHaveBeenCalledWith(['kobato.service'])
    expect(calls.order).toEqual(['close', 'shutdown'])
    expect(childProcessMocks.spawn).not.toHaveBeenCalled()
    expect(serve).not.toHaveBeenCalled()
  })

  it('exits without respawning when systemd refuses the restart, so the unit alone restarts the service', async () => {
    restartMocks.managedServices.mockReturnValue(['kobato.service'])
    restartMocks.restartManagedServices.mockResolvedValue(false)
    const job = await loadJob()
    job.startUpdateJob('v9.9.9')

    await vi.waitFor(
      () => {
        expect(requestShutdown).toHaveBeenCalledOnce()
      },
      { timeout: 2_000 },
    )

    expect(restartMocks.restartManagedServices).toHaveBeenCalledWith(['kobato.service'])
    expect(calls.order).toEqual(['close', 'shutdown'])
    expect(childProcessMocks.spawn).not.toHaveBeenCalled()
    expect(serve, 'the listener is not restored — the unit alone restarts the service').not.toHaveBeenCalled()
  })

  it('recovers when the spawned child emits an async error', async () => {
    const job = await loadJob()
    job.startUpdateJob('v9.9.9')

    await vi.waitFor(
      () => {
        expect(childRef.errorListener).toBeDefined()
      },
      { timeout: 2_000 },
    )

    childRef.errorListener!(new Error('spawn ENOENT'))

    await vi.waitFor(
      () => {
        expect(job.getUpdateJobStatus().state).toBe('failed')
      },
      { timeout: 2_000 },
    )

    expect(serve, 'the real restart re-binds the listener once the respawn fails').toHaveBeenCalledOnce()
    expect(calls.order).toEqual(['close', 'spawn', 'shutdown'])
    expect(lifecycle.getServerPhase()).toBe('running')
    expect(container.httpServer).not.toBeNull()
    expect(job.getUpdateJobStatus()).toMatchObject({
      state: 'failed',
      error: 'spawn ENOENT',
      targetVersion: 'v9.9.9',
    })
    expect(() => job.startUpdateJob('v9.9.10')).not.toThrow()
  })

  it('re-binds the listener and marks the job failed when spawn throws synchronously', async () => {
    const job = await loadJob()
    childProcessMocks.spawn.mockImplementation(() => {
      calls.order.push('spawn')
      throw new Error('spawn ENOENT')
    })

    job.startUpdateJob('v9.9.9')

    await vi.waitFor(
      () => {
        expect(serve).toHaveBeenCalledOnce()
      },
      { timeout: 2_000 },
    )

    expect(calls.order).toEqual(['close', 'spawn'])
    expect(lifecycle.getServerPhase()).toBe('running')
    expect(requestShutdown).not.toHaveBeenCalled()
    expect(job.getUpdateJobStatus()).toMatchObject({
      state: 'failed',
      error: 'spawn ENOENT',
      targetVersion: 'v9.9.9',
    })
    expect(() => job.startUpdateJob('v9.9.10')).not.toThrow()
  })

  it('still marks the job failed when restoring the listener itself fails', async () => {
    const job = await loadJob()
    childProcessMocks.spawn.mockImplementation(() => {
      calls.order.push('spawn')
      throw new Error('spawn ENOENT')
    })
    serve.mockImplementationOnce(() => {
      throw new Error('bind EADDRINUSE')
    })

    job.startUpdateJob('v9.9.9')

    await vi.waitFor(
      () => {
        expect(job.getUpdateJobStatus().state).toBe('failed')
      },
      { timeout: 2_000 },
    )

    expect(serve).toHaveBeenCalledOnce()
    expect(lifecycle.getServerPhase()).toBe('failed')
    expect(requestShutdown).not.toHaveBeenCalled()
    expect(() => job.startUpdateJob('v9.9.10')).not.toThrow()
  })
})
