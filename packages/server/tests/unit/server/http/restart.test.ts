import type { ServerType } from '@hono/node-server'
import type { Database } from '@kobato/db/sqlite/database'
import type { RestartInputs } from '@kobato/server/infra/lifecycle'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import {
  configureRestart,
  getServerPhase,
  restartServer,
  setHttpServer,
  setServerPhase,
} from '@kobato/server/infra/lifecycle'
import { Server as NodeHttpServer } from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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
