import type { ServerType } from '@hono/node-server'
import type { Database } from '@kobato/db/sqlite/database'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { Server as NodeHttpServer } from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { RestartInputs } from '../../../../src/infra/lifecycle'

import { RESTART_REPLAY_STEPS } from '../../../../src/bootstrap/start-kobato'
import {
  __clearSectionChangeHandlersForTests,
  registerSectionChangeHandler,
} from '../../../../src/domains/settings/services/section-changes'
import { stopAllScheduledJobs } from '../../../../src/infra/job-registry'
import {
  configureRestart,
  getServerPhase,
  restartServer,
  setHttpServer,
  setServerPhase,
} from '../../../../src/infra/lifecycle'
import { __clearLogCaptureForTests, __logCaptureForTests } from '../../../../src/infra/logger'

vi.mock('@hono/node-server', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@hono/node-server')>()
  const { unsafeCast } = await import('@kobato/api/floor/utils/unsafe-cast')
  return {
    ...mod,
    serve: vi.fn().mockReturnValue(
      unsafeCast<ServerType>({
        close: vi.fn(),
        closeIdleConnections: vi.fn(),
      }),
    ),
  }
})

const { serve } = await import('@hono/node-server')
const serveMock = vi.mocked(serve)

function fakeRestartInputs(app: RestartInputs['app']): RestartInputs {
  return {
    app,
    getDb: () => unsafeCast<Database>({}),
    refreshSettings: () => Promise.resolve(undefined),
    replaySteps: [],
  }
}

describe('server/http/restart — restartServer', () => {
  beforeEach(() => {
    serveMock.mockClear()
  })

  afterEach(() => {
    setServerPhase('running')
  })

  it('sets phase to running even when httpServer is null (dev mode)', async () => {
    const fakeApp = unsafeCast<RestartInputs['app']>({ fetch: vi.fn() })
    configureRestart(fakeRestartInputs(fakeApp))
    setServerPhase('restarting')
    await restartServer()
    expect(getServerPhase()).toBe('running')
  })

  it('does nothing when already restarting', async () => {
    const closeMock = vi.fn((cb: () => void) => cb())
    const fakeServer = new NodeHttpServer()
    Object.assign(fakeServer, {
      close: closeMock,
      closeIdleConnections: vi.fn(),
    })

    const fakeApp = unsafeCast<RestartInputs['app']>({ fetch: vi.fn() })

    setHttpServer(unsafeCast<ServerType>(fakeServer))
    configureRestart(fakeRestartInputs(fakeApp))
    setServerPhase('restarting')

    const p1 = restartServer()
    const p2 = restartServer()
    await Promise.all([p1, p2])

    expect(closeMock).toHaveBeenCalledTimes(1)
    expect(serveMock).toHaveBeenCalledTimes(1)
  })

  it('sets phase to failed when restart crashes', async () => {
    const closeMock = vi.fn((cb: () => void) => cb())
    const fakeServer = new NodeHttpServer()
    Object.assign(fakeServer, {
      close: closeMock,
      closeIdleConnections: vi.fn(),
    })

    serveMock.mockImplementationOnce(() => {
      throw new Error('port in use')
    })

    const fakeApp = unsafeCast<RestartInputs['app']>({ fetch: vi.fn() })
    setHttpServer(unsafeCast<ServerType>(fakeServer))
    configureRestart(fakeRestartInputs(fakeApp))
    setServerPhase('restarting')

    await expect(restartServer()).rejects.toThrow('port in use')
    expect(getServerPhase()).toBe('failed')
  })
})

describe('server/http/restart — the boot-step replay', () => {
  beforeEach(() => {
    serveMock.mockClear()
    __clearSectionChangeHandlersForTests()
    stopAllScheduledJobs()
  })

  afterEach(() => {
    setServerPhase('running')
  })

  it('replays the audited include list, named and ordered', () => {
    expect(RESTART_REPLAY_STEPS.map((step) => step.name)).toEqual([
      'job-registry',
      'observability-runtime',
      'observability-retention',
      'section-changes',
    ])
  })

  it('runs the replay steps after the refresh', async () => {
    const order: string[] = []
    const fakeApp = unsafeCast<RestartInputs['app']>({ fetch: vi.fn() })
    configureRestart({
      app: fakeApp,
      getDb: () => unsafeCast<Database>({}),
      refreshSettings: () => {
        order.push('refresh')
        return Promise.resolve(undefined)
      },
      replaySteps: [
        {
          name: 'job-registry',
          run: () => {
            order.push('job-registry')
          },
        },
        {
          name: 'observability-runtime',
          run: () => {
            order.push('observability-runtime')
          },
        },
      ],
    })
    setServerPhase('restarting')
    await restartServer()
    expect(order).toEqual(['refresh', 'job-registry', 'observability-runtime'])
    expect(getServerPhase()).toBe('running')
  })

  it('skips the replay when the refresh throws', async () => {
    const replay = vi.fn()
    const fakeApp = unsafeCast<RestartInputs['app']>({ fetch: vi.fn() })
    configureRestart({
      app: fakeApp,
      getDb: () => unsafeCast<Database>({}),
      refreshSettings: () => Promise.reject(new Error('refresh failed')),
      replaySteps: [{ name: 'job-registry', run: replay }],
    })
    setServerPhase('restarting')
    await restartServer()
    expect(replay).not.toHaveBeenCalled()
    expect(getServerPhase()).toBe('running')
  })

  it('warns a rejecting replay step and still runs the later steps into running phase', async () => {
    __clearLogCaptureForTests()
    const later = vi.fn()
    const fakeApp = unsafeCast<RestartInputs['app']>({ fetch: vi.fn() })
    configureRestart({
      app: fakeApp,
      getDb: () => unsafeCast<Database>({}),
      refreshSettings: () => Promise.resolve(undefined),
      replaySteps: [
        { name: 'a', run: () => Promise.reject(new Error('boom')) },
        { name: 'b', run: later },
      ],
    })
    setServerPhase('restarting')
    await restartServer()
    expect(later).toHaveBeenCalledTimes(1)
    expect(getServerPhase()).toBe('running')
    const warnings = __logCaptureForTests().filter((entry) => entry.msg === 'restart replay step failed')
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatchObject({ level: 'warn', ctx: { step: 'a', err: 'boom' } })
  })

  it('runs each distinct section change handler once when the refresh succeeds', async () => {
    const order: string[] = []
    const reclaim = vi.fn(() => {
      order.push('reclaim')
    })
    const reschedule = vi.fn(() => {
      order.push('reschedule')
    })
    registerSectionChangeHandler('general', reclaim)
    registerSectionChangeHandler('content', reclaim)
    registerSectionChangeHandler('assets', reclaim)
    registerSectionChangeHandler('sidebar', reclaim)
    registerSectionChangeHandler('fonts', reclaim)
    registerSectionChangeHandler('backup', reschedule)
    const fakeApp = unsafeCast<RestartInputs['app']>({ fetch: vi.fn() })
    configureRestart({
      app: fakeApp,
      getDb: () => unsafeCast<Database>({}),
      refreshSettings: () => Promise.resolve(undefined),
      replaySteps: RESTART_REPLAY_STEPS,
    })
    setServerPhase('restarting')
    await restartServer()
    expect(order).toEqual(['reclaim', 'reschedule'])
    expect(reclaim).toHaveBeenCalledOnce()
    expect(reschedule).toHaveBeenCalledOnce()
    expect(getServerPhase()).toBe('running')
  })

  it('runs no section change handler when the refresh throws', async () => {
    const handler = vi.fn()
    registerSectionChangeHandler('backup', handler)
    const fakeApp = unsafeCast<RestartInputs['app']>({ fetch: vi.fn() })
    configureRestart({
      app: fakeApp,
      getDb: () => unsafeCast<Database>({}),
      refreshSettings: () => Promise.reject(new Error('refresh failed')),
      replaySteps: RESTART_REPLAY_STEPS,
    })
    setServerPhase('restarting')
    await restartServer()
    expect(handler).not.toHaveBeenCalled()
    expect(getServerPhase()).toBe('running')
  })
})
