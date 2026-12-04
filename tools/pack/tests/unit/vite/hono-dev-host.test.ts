import type { AddressInfo } from 'node:net'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { honoDevHost, withoutViteConfigFlag } from '@kobato/pack/vite/hono-dev-host'
import { parseConfigArg } from '@kobato/server/infra/config-arg'
import { __resetDevHostStateForTests, devHostState } from '@kobato/server/infra/dev-host-state'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer as createHttpServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { createServer } from 'vite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const PROBE = 'kobatoDevHostProbe'
const VITE_DEV_SERVER_SLOT = Symbol.for('kobato.vite-dev-server')

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isFetchHandler(value: unknown): value is () => Response {
  return typeof value === 'function'
}

let root: string
let previousNodeEnv: string | undefined
let previousArgv: string[]

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'kobato-dev-host-'))
  mkdirSync(join(root, 'src'))
  previousNodeEnv = process.env.NODE_ENV
  previousArgv = [...process.argv]
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
  process.argv = previousArgv
  Reflect.deleteProperty(globalThis, PROBE)
  Reflect.deleteProperty(globalThis, VITE_DEV_SERVER_SLOT)
  __resetDevHostStateForTests()
  if (previousNodeEnv === undefined) {
    Reflect.deleteProperty(process.env, 'NODE_ENV')
  } else {
    process.env.NODE_ENV = previousNodeEnv
  }
})

describe('honoDevHost', () => {
  it('marks the process as a dev host before the entry evaluates, strips the Vite config flag the server would misread, and the entry sees no import.meta.hot', async () => {
    expect(devHostState()).toBeUndefined()
    process.argv = [
      process.execPath,
      'react-router',
      'dev',
      'apps/kobato',
      '--config',
      'apps/kobato/vite.config.ts',
      '--port',
      '4321',
    ]
    writeFileSync(
      join(root, 'src/server.ts'),
      [
        "Reflect.set(globalThis, 'kobatoDevHostProbe', {",
        "  marked: Reflect.get(globalThis, Symbol.for('kobato.server.dev-host')) === true,",
        '  hot: import.meta.hot,',
        '  argv: process.argv.slice(2),',
        '})',
        "export default { fetch: () => new Response('ok') }",
      ].join('\n'),
    )

    const server = await createServer({
      root,
      configFile: false,
      logLevel: 'silent',
      plugins: [honoDevHost({ entry: 'src/server.ts' })],
      server: { middlewareMode: true, hmr: false, watch: null },
    })
    try {
      const entry: unknown = await server.ssrLoadModule('src/server.ts')
      const probe: unknown = Reflect.get(globalThis, PROBE)
      if (!isRecord(probe)) {
        throw new TypeError('the dev-host probe entry published no probe record on globalThis')
      }

      expect(probe.marked).toBe(true)
      expect(probe.hot).toBeUndefined()
      expect(
        probe.argv,
        "Vite's --config names the Vite config; the kobato server reads the same flag for kobato.config.json, so the dev host " +
          'drops it before the entry evaluates and leaves every other Vite flag in place',
      ).toEqual(['dev', 'apps/kobato', '--port', '4321'])
      expect(devHostState(), 'the server-side reader sees the marker the plugin set').toBeDefined()
      if (!isRecord(entry) || !isRecord(entry.default) || !isFetchHandler(entry.default.fetch)) {
        throw new TypeError('the dev-host probe entry exposes no default fetch handler')
      }
      const response: unknown = entry.default.fetch()
      if (!(response instanceof Response)) {
        throw new TypeError('the probe handler answered no Response')
      }
      expect(await response.text()).toBe('ok')
      expect(
        Reflect.get(globalThis, VITE_DEV_SERVER_SLOT),
        'exposeViteDevServer published the dev server',
      ).toBeDefined()
    } finally {
      await server.close()
    }
  }, 30_000)

  it('drops every spelling of the Vite config flag and nothing else', () => {
    expect(
      withoutViteConfigFlag(['node', 'vite', '--config=x.ts', '-c', 'y.ts', '--port', '1', '--strictPort']),
    ).toEqual(['node', 'vite', '--port', '1', '--strictPort'])
    expect(withoutViteConfigFlag(['node', 'vite', '--config'])).toEqual(['node', 'vite'])
  })

  it('serves every path through the entry except the ones excluded for Vite', async () => {
    writeFileSync(join(root, 'src/server.ts'), "export default { fetch: () => new Response('ok') }")

    const server = await createServer({
      root,
      configFile: false,
      logLevel: 'silent',
      appType: 'custom',
      plugins: [honoDevHost({ entry: 'src/server.ts', exclude: [/^\/admin(?:\/|$)/] })],
      server: { middlewareMode: true, hmr: false, watch: null },
    })
    const http = createHttpServer((req, res) => {
      server.middlewares(req, res)
    })
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve))
    const port = unsafeCast<AddressInfo>(http.address()).port
    try {
      const api = await fetch(`http://127.0.0.1:${port}/rpc/ping`)
      expect(api.status).toBe(200)
      expect(await api.text()).toBe('ok')

      const spa = await fetch(`http://127.0.0.1:${port}/admin/signin`, { headers: { accept: 'text/html' } })
      expect(spa.status, 'an excluded path never reaches the entry and falls through to Vite').toBe(404)
      expect(await spa.text()).not.toBe('ok')
    } finally {
      await new Promise<void>((resolve) => http.close(() => resolve()))
      await server.close()
    }
  }, 30_000)

  it('stays in lockstep with the server config-arg reader: no spelling it reads survives the strip', () => {
    const spellings = [
      ['node', 'vite', 'apps/kobato', '--config', 'vite.config.ts'],
      ['node', 'vite', 'apps/kobato', '--config=vite.config.ts'],
      ['node', 'vite', 'apps/kobato', '-c', 'vite.config.ts'],
    ]
    for (const argv of spellings) {
      expect(parseConfigArg(argv), `${argv.join(' ')} is a spelling the server reads`).toBeDefined()
      expect(parseConfigArg(withoutViteConfigFlag(argv)), `${argv.join(' ')} must not reach the server`).toBeUndefined()
    }
  })
})
