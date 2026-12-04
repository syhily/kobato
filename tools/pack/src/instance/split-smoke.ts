import type { SmokeContext } from '@kobato/pack/instance/split-smoke-support'

import { pickFreePort, raceChildExit, writeLine } from '@kobato/pack/instance/process'
import { waitForHttp } from '@kobato/pack/instance/release-instance'
import { runCookieHygienePhase } from '@kobato/pack/instance/split-smoke-cookie-hygiene'
import { runDocumentsPhase } from '@kobato/pack/instance/split-smoke-documents'
import { runForwardingPhase } from '@kobato/pack/instance/split-smoke-forwarding'
import { runHydrationPhase } from '@kobato/pack/instance/split-smoke-hydration'
import { runImagesPhase } from '@kobato/pack/instance/split-smoke-images'
import { runInboundPhase } from '@kobato/pack/instance/split-smoke-inbound'
import { runRestrictedPhase } from '@kobato/pack/instance/split-smoke-restricted'
import { runSeededPostPhase } from '@kobato/pack/instance/split-smoke-seeded-post'
import { runStoragePhase } from '@kobato/pack/instance/split-smoke-storage'
import {
  bootKobato,
  bootNode,
  SHUTDOWN_TIMEOUT_MS,
  SMOKE_FONT_BYTES,
  SMOKE_FONT_HASH,
  SMOKE_SVG_BODY,
  SMOKE_STORAGE_BYTES,
  stopServer,
} from '@kobato/pack/instance/split-smoke-support'
import { runSyndicationPhase } from '@kobato/pack/instance/split-smoke-syndication'
import { runUninstalledPhase } from '@kobato/pack/instance/split-smoke-uninstalled'
import { runWorkspaceShellPhase } from '@kobato/pack/instance/split-smoke-workspace-shell'
import { makeTempDirs, smokeDatabases } from '@kobato/pack/instance/temp'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { execSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, rmSync } from 'node:fs'
import { mkdir, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const kobatoNodeEntry = join(REPO_ROOT, 'apps/kobato/build/server/cli.js')
const sayakaNodeEntry = join(REPO_ROOT, 'apps/sayaka/build/server/index.js')

let smokeContext: SmokeContext | null = null

export interface SmokePhase {
  name: string
  run: (ctx: SmokeContext) => Promise<void>
}

export const PHASES: readonly SmokePhase[] = [
  { name: 'uninstalled', run: runUninstalledPhase },
  { name: 'workspace shell', run: runWorkspaceShellPhase },
  { name: 'documents', run: runDocumentsPhase },
  { name: 'seeded post', run: runSeededPostPhase },
  { name: 'inbound protocols', run: runInboundPhase },
  { name: 'syndication', run: runSyndicationPhase },
  { name: 'images', run: runImagesPhase },
  { name: 'storage and fonts', run: runStoragePhase },
  { name: 'cookie hygiene', run: runCookieHygienePhase },
  { name: 'rpc forwarding', run: runForwardingPhase },
  { name: 'browser hydration', run: runHydrationPhase },
  { name: 'restricted server', run: runRestrictedPhase },
]

function stopChildrenSync(): void {
  for (const server of [smokeContext?.kobato ?? null, smokeContext?.sayaka ?? null]) {
    if (server !== null && !server.exitState.exited) {
      try {
        server.child.kill('SIGTERM')
      } catch {}
    }
  }
}

async function shutdownOnSignal(reason: string): Promise<void> {
  const context = smokeContext
  const failed = context?.results.some((result) => !result.ok) ?? false
  if (context?.chrome?.pid !== undefined) {
    try {
      process.kill(-context.chrome.pid, 'SIGKILL')
    } catch {}
  }
  for (const server of [context?.kobato ?? null, context?.sayaka ?? null]) {
    if (server !== null && !server.exitState.exited) {
      server.child.kill('SIGTERM')
      await raceChildExit(server.child, server.exitState, SHUTDOWN_TIMEOUT_MS).catch(() => undefined)
    }
  }
  const tempRoot = context?.dirs.root ?? null
  if (tempRoot !== null) {
    if (failed) {
      writeLine(`    ${reason}: stopped all children, kept ${tempRoot} (a check failed)`)
    } else {
      try {
        execSync(`pkill -9 -f '${tempRoot}'`, { stdio: 'ignore' })
      } catch {}
      for (let attempt = 0; attempt < 5 && existsSync(tempRoot); attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 400))
        await rm(tempRoot, { recursive: true, force: true }).catch(() => undefined)
      }
      if (existsSync(tempRoot)) {
        writeLine(`    ${reason}: stopped all children, could not fully remove ${tempRoot}`)
      } else {
        writeLine(`    ${reason}: stopped all children, removed ${tempRoot}`)
      }
    }
  }
  process.exit(1)
}

process.on('SIGTERM', () => {
  void shutdownOnSignal('SIGTERM')
})
process.on('SIGINT', () => {
  void shutdownOnSignal('SIGINT')
})
process.on('exit', () => {
  stopChildrenSync()
  if (smokeContext !== null && !smokeContext.results.some((result) => !result.ok)) {
    try {
      rmSync(smokeContext.dirs.root, { recursive: true, force: true })
    } catch {}
  }
})

async function main(): Promise<void> {
  for (const artifact of [kobatoNodeEntry, sayakaNodeEntry]) {
    await stat(artifact).catch(() => {
      throw new Error(`${artifact} not found — run pnpm run build first`)
    })
  }
  writeLine('    mode: node builds (build/server)')

  const dirs = await makeTempDirs()
  await mkdir(join(dirs.data, 'storage/fonts', SMOKE_FONT_HASH), { recursive: true })
  await writeFile(join(dirs.data, 'storage/fonts', SMOKE_FONT_HASH, 'chunk-001.woff2'), SMOKE_FONT_BYTES)
  await mkdir(join(dirs.data, 'storage/images'), { recursive: true })
  await writeFile(join(dirs.data, 'storage/images/split-smoke.jpg'), SMOKE_STORAGE_BYTES)
  await mkdir(join(dirs.data, 'storage/branding'), { recursive: true })
  await writeFile(join(dirs.data, 'storage/branding/smoke-logo.svg'), SMOKE_SVG_BODY)
  const databases = smokeDatabases(dirs)
  const configPath = join(dirs.root, 'kobato.config.json')
  const kobatoPort = await pickFreePort()
  const sayakaPort = await pickFreePort()
  const kobatoOrigin = `http://127.0.0.1:${kobatoPort}`
  const sayakaOrigin = `http://127.0.0.1:${sayakaPort}`
  const kobatoLog = join(dirs.root, 'kobato.log')
  const sayakaLog = join(dirs.root, 'sayaka.log')

  writeLine(`    kobato:  ${kobatoOrigin} (log: ${kobatoLog})`)
  writeLine(`    sayaka:  ${sayakaOrigin} (log: ${sayakaLog})`)
  writeLine(`    temp dir: ${dirs.root}`)

  const ctx: SmokeContext = {
    results: [],
    dirs,
    databases,
    configPath,
    kobatoEntry: kobatoNodeEntry,
    sayakaEntry: sayakaNodeEntry,
    kobatoPort,
    sayakaPort,
    kobatoOrigin,
    sayakaOrigin,
    kobatoLog,
    sayakaLog,
    adminEmail: 'split-smoke@example.com',
    adminPassword: randomBytes(12).toString('hex'),
    kobato: null,
    sayaka: null,
    chrome: null,
    homeHtml: null,
    seededPost: null,
  }
  smokeContext = ctx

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
    const kobato = await bootKobato(ctx)
    const kobatoGate = await waitForHttp(`${kobatoOrigin}/health`, kobato.exitState)
    if (kobatoGate.status !== 303) {
      throw new Error(`expected kobato /health 303 on a fresh instance, got ${kobatoGate.status}`)
    }
    const sayaka = await bootNode(
      sayakaNodeEntry,
      [],
      {
        SAYAKA_HOST: '127.0.0.1',
        SAYAKA_PORT: String(sayakaPort),
        SAYAKA_KOBATO_RPC_URL: `${kobatoOrigin}/rpc`,
      },
      dirs.cwd,
      sayakaPort,
      sayakaLog,
    )
    ctx.sayaka = sayaka
    const sayakaGate = await waitForHttp(`${sayakaOrigin}/`, sayaka.exitState)
    if (sayakaGate.status !== 303) {
      throw new Error(`expected sayaka / 303 on a fresh instance, got ${sayakaGate.status}`)
    }

    for (const phase of PHASES) {
      writeLine(`\n== ${phase.name} ==`)
      await phase.run(ctx)
    }
  } catch (error) {
    keepTemp = true
    ctx.results.push({ name: 'boot', ok: false, detail: error instanceof Error ? error.message : String(error) })
    writeLine(`  FAIL  boot — ${error instanceof Error ? error.message : String(error)}`)
  } finally {
    if (ctx.sayaka !== null) {
      await stopServer(ctx.sayaka).catch(() => undefined)
    }
    if (ctx.kobato !== null) {
      await stopServer(ctx.kobato).catch(() => undefined)
    }
    if (!keepTemp && ctx.results.every((result) => result.ok)) {
      await rm(dirs.root, { recursive: true, force: true }).catch(() => undefined)
    } else {
      writeLine(`    temp dir kept for inspection: ${dirs.root}`)
    }
  }

  const failed = ctx.results.filter((result) => !result.ok)
  writeLine(`\nsplit smoke: ${ctx.results.length - failed.length}/${ctx.results.length} checks passed`)
  if (failed.length > 0) {
    writeLine(`    logs: ${kobatoLog} / ${sayakaLog}`)
    process.exitCode = 1
  }
}

await main()
