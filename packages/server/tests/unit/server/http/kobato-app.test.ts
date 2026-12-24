import type { ServerType } from '@hono/node-server'
import type { Database } from '@kobato/db/sqlite/database'
import type { AddressInfo } from 'node:net'

import { HTTP_SERVER_OPTIONS } from '@kobato/api/floor/utils/http-server-options'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { serverConfig } from '../../../../src/infra/config'
import { root } from '../../../../src/infra/logger'

vi.mock('@hono/node-server', () => ({
  serve: vi.fn(),
}))

vi.mock('../../../../src/http/middleware-pipeline', () => ({
  configureMiddleware: vi.fn(),
}))

const { serve } = await import('@hono/node-server')
const { configureMiddleware } = await import('../../../../src/http/middleware-pipeline')
const { createKobatoApp, listenKobato } = await import('../../../../src/http/kobato-app')
const { configureRestart, restartServer } = await import('../../../../src/infra/lifecycle')

const serveMock = vi.mocked(serve)
const configureMiddlewareMock = vi.mocked(configureMiddleware)

describe('createKobatoApp', () => {
  beforeEach(() => {
    configureMiddlewareMock.mockReset()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('runs the middleware pipeline with the gate policy and hands the app to the mount', () => {
    const mounted = vi.fn()
    const installGate = { exemptPaths: ['/x'], exemptPrefixes: ['/y/'], redirect: '/x' } as const
    const cookieExemptPrefixes = ['/y/'] as const
    const app = createKobatoApp({ mount: mounted, installGate, cookieExemptPrefixes })

    expect(configureMiddlewareMock).toHaveBeenCalledTimes(1)
    expect(configureMiddlewareMock.mock.calls[0]![0]).toBe(app)
    expect(configureMiddlewareMock.mock.calls[0]![1]).toEqual({ installGate, cookieExemptPrefixes })
    expect(mounted).toHaveBeenCalledWith(app)
  })

  it('stays a bare API shell when nothing is mounted', async () => {
    configureMiddlewareMock.mockImplementation((candidate) => {
      candidate.all('*', (c) => c.text('api', 200))
    })
    const app = createKobatoApp()
    const res = await app.request('/admin/signin')
    expect(await res.text()).toBe('api')
  })
})

describe('listenKobato', () => {
  const fakeServer = { id: 'listening-server' }

  beforeEach(() => {
    configureMiddlewareMock.mockReset()
    serveMock.mockReset()
    serveMock.mockReturnValue(unsafeCast<ServerType>(fakeServer))
  })

  it('binds the configured host and port to the app fetch handler without touching the global objects', async () => {
    const app = createKobatoApp()

    expect(listenKobato(app)).toBe(fakeServer)

    expect(serveMock).toHaveBeenCalledTimes(1)
    const [options] = serveMock.mock.calls[0]!
    expect(options.port).toBe(serverConfig.server.port)
    expect(options.hostname).toBe(serverConfig.server.host)
    expect(options.overrideGlobalObjects).toBe(false)
    expect(options.serverOptions).toBe(HTTP_SERVER_OPTIONS)
    const fetchHandler = unsafeCast<(request: Request) => Promise<Response>>(options.fetch)
    const res = await fetchHandler(new Request('http://127.0.0.1/nowhere'))
    expect(res.status).toBe(404)
  })

  it('announces the backend start and the local URL once the socket listens', () => {
    const infoSpy = vi.spyOn(root, 'info').mockImplementation(() => undefined)
    try {
      listenKobato(createKobatoApp())

      const onListening = serveMock.mock.calls[0]![1]!
      onListening(unsafeCast<AddressInfo>({ address: '127.0.0.1', family: 'IPv4', port: 4321 }))

      expect(infoSpy).toHaveBeenCalledWith({ port: 4321 }, '🚀 Backend server started')
      expect(infoSpy).toHaveBeenCalledWith({ url: 'http://127.0.0.1:4321' }, '🌍 Local server URL')
    } finally {
      infoSpy.mockRestore()
    }
  })

  it('serves a cold boot and a restart through the same listener options', async () => {
    const app = createKobatoApp()
    listenKobato(app)
    configureRestart({
      app,
      getDb: () => unsafeCast<Database>({}),
      refreshSettings: () => Promise.resolve(undefined),
      replaySteps: [],
    })
    await restartServer()

    expect(serveMock).toHaveBeenCalledTimes(2)
    const { fetch: coldBootFetch, ...coldBootOptions } = serveMock.mock.calls[0]![0]
    const { fetch: restartFetch, ...restartOptions } = serveMock.mock.calls[1]![0]
    expect(coldBootOptions).toEqual({
      port: serverConfig.server.port,
      hostname: serverConfig.server.host,
      overrideGlobalObjects: false,
      serverOptions: HTTP_SERVER_OPTIONS,
    })
    expect(restartOptions).toEqual(coldBootOptions)
    for (const fetchHandler of [coldBootFetch, restartFetch]) {
      const res = await unsafeCast<(request: Request) => Promise<Response>>(fetchHandler)(
        new Request('http://127.0.0.1/nowhere'),
      )
      expect(res.status).toBe(404)
    }
  })
})
