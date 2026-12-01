import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls = vi.hoisted(() => {
  const order: string[] = []
  return { order }
})

const childRef = vi.hoisted(() => ({
  errorListener: undefined as ((err: Error) => void) | undefined,
}))

const lifecycleMocks = vi.hoisted(() => ({
  closeHttpServer: vi.fn(),
  requestShutdown: vi.fn(),
  restartServer: vi.fn(),
}))

const childProcessMocks = vi.hoisted(() => ({ spawn: vi.fn() }))

const pipelineMocks = vi.hoisted(() => ({ runSelfUpdate: vi.fn() }))

const restartMocks = vi.hoisted(() => ({
  managedServices: vi.fn((): string[] => []),
  restartManagedServices: vi.fn((): Promise<boolean> => Promise.resolve(false)),
}))

vi.mock('@kobato/server/infra/lifecycle', () => lifecycleMocks)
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

async function loadJob() {
  return import('@kobato/server/domains/update/job')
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
    lifecycleMocks.closeHttpServer.mockReset().mockImplementation(async () => {
      calls.order.push('close')
    })
    lifecycleMocks.requestShutdown.mockReset().mockImplementation(() => {
      calls.order.push('shutdown')
    })
    lifecycleMocks.restartServer.mockReset().mockResolvedValue(undefined)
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
        expect(lifecycleMocks.requestShutdown).toHaveBeenCalledOnce()
      },
      { timeout: 2_000 },
    )

    expect(calls.order).toEqual(['close', 'spawn', 'shutdown'])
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
        expect(lifecycleMocks.requestShutdown).toHaveBeenCalledOnce()
      },
      { timeout: 2_000 },
    )

    expect(restartMocks.restartManagedServices).toHaveBeenCalledWith(['kobato.service'])
    expect(calls.order).toEqual(['close', 'shutdown'])
    expect(childProcessMocks.spawn).not.toHaveBeenCalled()
  })

  it('exits without respawning when systemd refuses the restart, so the unit alone restarts the service', async () => {
    restartMocks.managedServices.mockReturnValue(['kobato.service'])
    restartMocks.restartManagedServices.mockResolvedValue(false)
    const job = await loadJob()
    job.startUpdateJob('v9.9.9')

    await vi.waitFor(
      () => {
        expect(lifecycleMocks.requestShutdown).toHaveBeenCalledOnce()
      },
      { timeout: 2_000 },
    )

    expect(restartMocks.restartManagedServices).toHaveBeenCalledWith(['kobato.service'])
    expect(calls.order).toEqual(['close', 'shutdown'])
    expect(childProcessMocks.spawn).not.toHaveBeenCalled()
    expect(lifecycleMocks.restartServer).not.toHaveBeenCalled()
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

    expect(lifecycleMocks.restartServer).toHaveBeenCalledOnce()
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
        expect(lifecycleMocks.restartServer).toHaveBeenCalledOnce()
      },
      { timeout: 2_000 },
    )

    expect(calls.order).toEqual(['close', 'spawn'])
    expect(lifecycleMocks.requestShutdown).not.toHaveBeenCalled()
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
    lifecycleMocks.restartServer.mockRejectedValue(new Error('bind EADDRINUSE'))

    job.startUpdateJob('v9.9.9')

    await vi.waitFor(
      () => {
        expect(job.getUpdateJobStatus().state).toBe('failed')
      },
      { timeout: 2_000 },
    )

    expect(() => job.startUpdateJob('v9.9.10')).not.toThrow()
  })
})
