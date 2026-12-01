import type { ExitState } from '@kobato/pack/instance/process'
import type { RunningReferenceFront } from '@kobato/pack/instance/reference-front'
import type { ChildProcess } from 'node:child_process'

import { isRecord } from '@kobato/api/floor/utils/type-guards'
import {
  pickFreePort,
  raceChildExit,
  scrubbedParentEnv,
  watchChildExit,
  writeLine,
} from '@kobato/pack/instance/process'
import { REFERENCE_FRONT_DOCUMENT, startReferenceFront } from '@kobato/pack/instance/reference-front'
import { waitForHttp } from '@kobato/pack/instance/sea-instance'
import { makeTempDirs, smokeDatabases } from '@kobato/pack/instance/temp'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createWriteStream, existsSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

interface CheckResult {
  name: string
  ok: boolean
}

interface RunningServer {
  child: ChildProcess
  exitState: ExitState
  port: number
  logPath: string
}

const SHUTDOWN_TIMEOUT_MS = 15_000
const SEA_MODE = process.argv.includes('--sea')
const kobatoBinary = join(REPO_ROOT, 'dist-sea/kobato')
const kobatoNodeEntry = join(REPO_ROOT, 'apps/kobato/build/server/index.js')
const kobatoCommand = SEA_MODE ? kobatoBinary : process.execPath
const kobatoBaseArgs = SEA_MODE ? [] : [kobatoNodeEntry]

const results: CheckResult[] = []

async function check(name: string, fn: () => string | undefined | Promise<string | undefined>): Promise<boolean> {
  try {
    const detail = (await fn()) ?? ''
    results.push({ name, ok: true })
    writeLine(`  PASS  ${name}${detail === '' ? '' : ` — ${detail}`}`)
    return true
  } catch (error) {
    results.push({ name, ok: false })
    writeLine(`  FAIL  ${name} — ${error instanceof Error ? error.message : String(error)}`)
    return false
  }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message)
  }
}

function normalizeBootstrap(envelope: Record<string, unknown>): Record<string, unknown> {
  const output = envelope.json
  return isRecord(output) ? { ...envelope, json: { ...output, csrfToken: 'normalized' } } : envelope
}

async function bootKobato(args: string[], cwd: string, port: number, logPath: string): Promise<RunningServer> {
  const logStream = createWriteStream(logPath, { flags: 'a' })
  const child = spawn(kobatoCommand, [...kobatoBaseArgs, ...args], {
    cwd,
    env: { ...scrubbedParentEnv(), NODE_ENV: 'production' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout?.pipe(logStream)
  child.stderr?.pipe(logStream)
  return { child, exitState: watchChildExit(child), port, logPath }
}

async function stopServer(server: RunningServer): Promise<void> {
  if (server.exitState.exited) {
    return
  }
  server.child.kill('SIGTERM')
  const outcome = await raceChildExit(server.child, server.exitState, SHUTDOWN_TIMEOUT_MS)
  if (outcome.timeout) {
    throw new Error(`kobato on port ${server.port} did not stop within ${SHUTDOWN_TIMEOUT_MS / 1000}s`)
  }
}

async function main(): Promise<void> {
  const artifact = SEA_MODE ? kobatoBinary : kobatoNodeEntry
  if (!existsSync(artifact)) {
    throw new Error(`${artifact} not found — run ${SEA_MODE ? 'pnpm run sea:build' : 'pnpm run build'} first`)
  }
  writeLine(`    mode: ${SEA_MODE ? 'SEA binary (dist-sea/kobato)' : 'node build (build/server)'}`)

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

  let kobato: RunningServer | null = null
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
    const gate = await waitForHttp(`${kobatoOrigin}/health`, kobato.exitState)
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
    results.push({ name: 'boot', ok: false })
    writeLine(`  FAIL  boot — ${error instanceof Error ? error.message : String(error)}`)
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
