import type { RunningReferenceFront } from '@kobato/pack/instance/reference-front'

import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { createCheckRunner, type CheckResult } from '@kobato/pack/instance/check'
import { pickFreePort, scrubbedParentEnv, writeLine } from '@kobato/pack/instance/process'
import { REFERENCE_FRONT_DOCUMENT, startReferenceFront } from '@kobato/pack/instance/reference-front'
import {
  SHUTDOWN_TIMEOUT_MS,
  bootServerProcess,
  stopServerProcess,
  waitForServerHttp,
  type BootedServer,
} from '@kobato/pack/instance/server-process'
import { makeTempDirs, smokeDatabases } from '@kobato/pack/instance/temp'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const kobatoNodeEntry = join(REPO_ROOT, 'apps/kobato/build/server/cli.js')

const results: CheckResult[] = []
const { check } = createCheckRunner({ results, write: writeLine })

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message)
  }
}

function normalizeBootstrap(envelope: Record<string, unknown>): Record<string, unknown> {
  const output = envelope.json
  return isRecord(output) ? { ...envelope, json: { ...output, csrfToken: 'normalized' } } : envelope
}

async function bootKobato(args: string[], cwd: string, port: number, logPath: string): Promise<BootedServer> {
  return bootServerProcess({
    command: process.execPath,
    args: [kobatoNodeEntry, ...args],
    cwd,
    env: { ...scrubbedParentEnv(), NODE_ENV: 'production' },
    port,
    logPath,
    flags: 'a',
  })
}

async function stopServer(server: BootedServer): Promise<void> {
  if ((await stopServerProcess(server)) === 'timeout') {
    throw new Error(`kobato on port ${server.port} did not stop within ${SHUTDOWN_TIMEOUT_MS / 1000}s`)
  }
}

async function main(): Promise<void> {
  if (!existsSync(kobatoNodeEntry)) {
    throw new Error(`${kobatoNodeEntry} not found — run pnpm run build first`)
  }
  writeLine('    mode: node build (build/server)')

  const dirs = await makeTempDirs()
  const databases = smokeDatabases(dirs)
  const configPath = join(dirs.root, 'kobato.config.json')
  const kobatoPort = await pickFreePort()
  const frontPort = await pickFreePort()
  const kobatoOrigin = `http://127.0.0.1:${kobatoPort}`
  const kobatoLog = join(dirs.root, 'kobato.log')
  writeLine(`    kobato:         ${kobatoOrigin} (log: ${kobatoLog})`)
  writeLine(`    reference front: http://127.0.0.1:${frontPort}`)
  writeLine(`    temp dir: ${dirs.root}`)

  let kobato: BootedServer | null = null
  let front: RunningReferenceFront | null = null
  const extraFronts: RunningReferenceFront[] = []
  let keepTemp = false

  try {
    await writeFile(
      configPath,
      `${JSON.stringify(
        {
          server: { host: '127.0.0.1', port: kobatoPort, loggingLevel: 'info' },
          security: {
            sessionSecret: randomBytes(48).toString('hex'),
            encryptionKey: randomBytes(48).toString('hex'),
            trustedProxies: [],
          },
          storage: {
            data: dirs.data,
            database: databases.database,
            analyticsDatabase: databases.analytics,
            defaultFont: '',
          },
        },
        null,
        2,
      )}\n`,
      { mode: 0o600 },
    )
    kobato = await bootKobato(['--config', configPath], dirs.cwd, kobatoPort, kobatoLog)
    const gate = await waitForServerHttp(`${kobatoOrigin}/health`, kobato.exitState)
    if (gate.status !== 303) {
      throw new Error(`expected kobato /health 303 on a fresh instance, got ${gate.status}`)
    }
    front = startReferenceFront({ kobatoOrigin, kobatoRpcUrl: `${kobatoOrigin}/rpc`, port: frontPort })
    const frontOrigin = front.origin

    await check('the reference front serves its own document outside the forwarded families', async () => {
      const res = await fetch(`${frontOrigin}/`)
      assert(res.status === 200, `expected 200, got ${res.status}`)
      assert((await res.text()) === REFERENCE_FRONT_DOCUMENT, 'unexpected document body')
    })

    await check(
      'forwarded /rpc/public/content/bootstrap answers kobato own envelope (same status, same shape, same install state)',
      async () => {
        const body = JSON.stringify({ json: { scope: 'public' } })
        const [viaFront, direct] = await Promise.all([
          fetch(`${frontOrigin}/rpc/public/content/bootstrap`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body,
          }),
          fetch(`${kobatoOrigin}/rpc/public/content/bootstrap`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body,
          }),
        ])
        assert(viaFront.status === direct.status, `status ${viaFront.status} vs kobato ${direct.status}`)
        assert(viaFront.status === 200, `expected 200, got ${viaFront.status}`)
        assert(viaFront.headers.get('content-type')?.includes('application/json') === true, 'expected JSON')
        const viaEnvelope: unknown = await viaFront.json()
        const directEnvelope: unknown = await direct.json()
        if (!isRecord(viaEnvelope) || !isRecord(directEnvelope)) {
          throw new Error('expected an oRPC envelope object')
        }
        if (JSON.stringify(normalizeBootstrap(viaEnvelope)) !== JSON.stringify(normalizeBootstrap(directEnvelope))) {
          throw new Error('the forwarded payload differs from kobato own beyond the volatile csrfToken')
        }
        const output = viaEnvelope.json
        if (!isRecord(output)) {
          throw new Error('the forwarded envelope carries no json output')
        }
        assert(
          output.installState === 'noAdmin',
          `expected the uninstalled bootstrap envelope, got ${JSON.stringify(output.installState)}`,
        )
        return `install state ${output.installState} through the front, ${Object.keys(output).length} output keys`
      },
    )

    await check('forwarded /admin/signin is kobato workspace shell with a nonce CSP', async () => {
      const [viaFront, direct] = await Promise.all([
        fetch(`${frontOrigin}/admin/signin`),
        fetch(`${kobatoOrigin}/admin/signin`),
      ])
      assert(viaFront.status === 200 && direct.status === 200, `status ${viaFront.status} vs kobato ${direct.status}`)
      const csp = viaFront.headers.get('Content-Security-Policy') ?? ''
      assert(/'nonce-[A-Za-z0-9+/=]+'/.test(csp), 'the forwarded shell carries no nonce CSP')
      const [viaText, directText] = await Promise.all([viaFront.text(), direct.text()])
      assert(
        viaText.replace(/nonce="[^"]+"/g, 'nonce') === directText.replace(/nonce="[^"]+"/g, 'nonce'),
        'shell bodies differ',
      )
    })

    await check('forwarded /editor/post/new is the shell too', async () => {
      const res = await fetch(`${frontOrigin}/editor/post/new`)
      assert(res.status === 200, `expected 200, got ${res.status}`)
      assert((res.headers.get('Content-Type') ?? '').startsWith('text/html'), 'expected the shell document')
    })

    await check('a forwarded /admin/assets miss answers kobato 404, not the front own', async () => {
      const res = await fetch(`${frontOrigin}/admin/assets/missing.js`)
      assert(res.status === 404, `expected 404, got ${res.status}`)
    })

    await check('POST /webmention over the 16 KiB cap answers 413 before kobato is contacted', async () => {
      const res = await fetch(`${frontOrigin}/webmention`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: `source=${'a'.repeat(20 * 1024)}&target=https://example.com/`,
      })
      assert(res.status === 413, `expected 413, got ${res.status}`)
    })

    await check('POST /api/rum/intake/* over the 1 MiB cap answers 413 with no-store', async () => {
      const res = await fetch(`${frontOrigin}/api/rum/intake/test`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: 'a'.repeat(1024 * 1024 + 1),
      })
      assert(res.status === 413, `expected 413, got ${res.status}`)
      assert(res.headers.get('Cache-Control') === 'no-store', 'the relay must answer no-store')
    })

    await check('POST /api/rum/intake/* with a compressed batch is vetoed with 415', async () => {
      const res = await fetch(`${frontOrigin}/api/rum/intake/test`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-encoding': 'gzip' },
        body: 'e30=',
      })
      assert(res.status === 415, `expected 415, got ${res.status}`)
    })

    await check('an in-range RUM batch is relayed to kobato and answered no-store', async () => {
      const res = await fetch(`${frontOrigin}/api/rum/intake/test`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'event', name: 'smoke' }),
      })
      assert(res.status !== 502 && res.status < 500, `expected a relayed answer, got ${res.status}`)
      assert(res.headers.get('Cache-Control') === 'no-store', 'the relay must answer no-store')
      return `status ${res.status}`
    })

    await check('an unreachable upstream answers 502 Bad Gateway plain text', async () => {
      const deadPort = await pickFreePort()
      const dead = startReferenceFront({
        kobatoOrigin: `http://127.0.0.1:${deadPort}`,
        kobatoRpcUrl: `http://127.0.0.1:${deadPort}/rpc`,
        port: await pickFreePort(),
      })
      extraFronts.push(dead)
      const res = await fetch(`${dead.origin}/admin/signin`)
      assert(res.status === 502, `expected 502, got ${res.status}`)
      const body = await res.text()
      assert(body.includes('Bad Gateway'), 'expected the plain-text reason phrase')
      dead.server.close()
      extraFronts.pop()
    })
  } catch (error) {
    keepTemp = true
    const bootDetail = error instanceof Error ? error.message : String(error)
    results.push({ name: 'boot', ok: false, detail: bootDetail })
    writeLine(`  FAIL  boot — ${bootDetail}`)
  } finally {
    for (const extra of extraFronts) {
      extra.server.close()
    }
    if (front !== null) {
      const running = front
      await new Promise<void>((resolve) => running.server.close(() => resolve()))
    }
    if (kobato !== null) {
      await stopServer(kobato).catch(() => undefined)
    }
    if (!keepTemp && results.every((result) => result.ok)) {
      await rm(dirs.root, { recursive: true, force: true }).catch(() => undefined)
    } else {
      writeLine(`    temp dir kept for inspection: ${dirs.root}`)
    }
  }

  const failed = results.filter((result) => !result.ok)
  writeLine(`\nsdk smoke: ${results.length - failed.length}/${results.length} checks passed`)
  if (failed.length > 0) {
    writeLine(`    log: ${kobatoLog}`)
    process.exitCode = 1
  }
}

await main()
