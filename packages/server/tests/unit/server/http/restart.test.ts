import type { ServerType } from '@hono/node-server'
import type { RestartInputs } from '@kobato/server/infra/lifecycle'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { RESTART_REPLAY_STEPS } from '@kobato/server/bootstrap/start-kobato'
import { stopAllScheduledJobs } from '@kobato/server/infra/job-compat'
import {
  configureRestart,
  getServerPhase,
  restartServer,
  setHttpServer,
  setServerPhase,
} from '@kobato/server/infra/lifecycle'
import { clearCapturedLogs, capturedLogs } from '@kobato/server/infra/logger'
import { drizzle } from 'drizzle-orm/node-sqlite'
import { Server as NodeHttpServer } from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@hono/node-server', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@hono/node-server')>()
  const { testFixture: fixtureFn } = await import('@kobato/api/tests/utils/type-fixture')
  return {
    ...mod,
    serve: vi.fn().mockReturnValue(
      fixtureFn<ServerType>({
        close: vi.fn(),
        closeIdleConnections: vi.fn(),
      }),
    ),
  }
})

const { serve } = await import('@hono/node-server')
const serveMock = vi.mocked(serve)

function fakeRestartInputs(listen: RestartInputs['listen']): RestartInputs {
  return {
    listen,
    getDb: () => drizzle.mock(),
    refreshSettings: () => Promise.resolve(undefined),
    replaySteps: [],
  }
}

function fakeListen(): RestartInputs['listen'] {
  const fetch: (req: Request) => Promise<Response> = vi.fn(async () => new Response('ok'))
  return (onListening) => serve({ fetch, port: 0, hostname: '127.0.0.1' }, onListening)
}

describe('server/http/restart — restartServer', () => {
  beforeEach(() => {
    serveMock.mockClear()
  })

  afterEach(() => {
    setServerPhase('running')
  })

  it('sets phase to running even when httpServer is null (dev mode)', async () => {
    configureRestart(fakeRestartInputs(fakeListen()))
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

    setHttpServer(testFixture<ServerType>(fakeServer))
    configureRestart(fakeRestartInputs(fakeListen()))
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

    setHttpServer(testFixture<ServerType>(fakeServer))
    configureRestart(fakeRestartInputs(fakeListen()))
    setServerPhase('restarting')

    await expect(restartServer()).rejects.toThrow('port in use')
    expect(getServerPhase()).toBe('failed')
  })
})

describe('server/http/restart — the boot-step replay', () => {
  beforeEach(() => {
    serveMock.mockClear()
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
    configureRestart({
      ...fakeRestartInputs(fakeListen()),
      getDb: () => drizzle.mock(),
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
    configureRestart({
      ...fakeRestartInputs(fakeListen()),
      getDb: () => drizzle.mock(),
      refreshSettings: () => Promise.reject(new Error('refresh failed')),
      replaySteps: [{ name: 'job-registry', run: replay }],
    })
    setServerPhase('restarting')
    await restartServer()
    expect(replay).not.toHaveBeenCalled()
    expect(getServerPhase()).toBe('running')
  })

  it('warns a rejecting replay step and still runs the later steps into running phase', async () => {
    clearCapturedLogs()
    const later = vi.fn()
    configureRestart({
      ...fakeRestartInputs(fakeListen()),
      getDb: () => drizzle.mock(),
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
    const warnings = capturedLogs().filter((entry) => entry.msg === 'restart replay step failed')
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatchObject({ level: 'warn', ctx: { step: 'a', err: 'boom' } })
  })

  it('replays section change handlers during restartServer without throwing when settings are hydrated', async () => {
    configureRestart({
      ...fakeRestartInputs(fakeListen()),
      getDb: () => drizzle.mock(),
      refreshSettings: () => Promise.resolve(undefined),
      replaySteps: RESTART_REPLAY_STEPS,
    })
    setServerPhase('restarting')
    await restartServer()
    expect(getServerPhase()).toBe('running')
  })

  it('aborts replay when settings refresh fails during restart', async () => {
    const runReplay = vi.fn()
    configureRestart({
      ...fakeRestartInputs(fakeListen()),
      getDb: () => drizzle.mock(),
      refreshSettings: () => Promise.reject(new Error('refresh failed')),
      replaySteps: [{ name: 'section-changes', run: runReplay }],
    })
    setServerPhase('restarting')
    await restartServer()
    expect(runReplay).not.toHaveBeenCalled()
  })
})
