import type { SmokeContext } from '@kobato/pack/instance/split-smoke-context'

import { pickFreePort, raceChildExit, runEntry, writeLine } from '@kobato/pack/instance/process'
import { SHUTDOWN_TIMEOUT_MS, waitForServerHttp } from '@kobato/pack/instance/server-process'
import { runSmokeSuite, stopServerOrFail, writeKobatoSmokeConfig } from '@kobato/pack/instance/smoke-suite'
import { bootKobato, bootNode } from '@kobato/pack/instance/split-smoke-boot'
import { runCookieHygienePhase } from '@kobato/pack/instance/split-smoke-cookie-hygiene'
import { runDocumentsPhase } from '@kobato/pack/instance/split-smoke-documents'
import {
  SMOKE_FONT_BYTES,
  SMOKE_FONT_HASH,
  SMOKE_STORAGE_BYTES,
  SMOKE_SVG_BODY,
} from '@kobato/pack/instance/split-smoke-fixtures'
import { runForwardingPhase } from '@kobato/pack/instance/split-smoke-forwarding'
import { runHydrationPhase } from '@kobato/pack/instance/split-smoke-hydration'
import { runImagesPhase } from '@kobato/pack/instance/split-smoke-images'
import { runInboundPhase } from '@kobato/pack/instance/split-smoke-inbound'
import { runRestrictedPhase } from '@kobato/pack/instance/split-smoke-restricted'
import { runSeededPostPhase } from '@kobato/pack/instance/split-smoke-seeded-post'
import { runStoragePhase } from '@kobato/pack/instance/split-smoke-storage'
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

interface SmokePhase {
  name: string
  run: (ctx: SmokeContext) => Promise<void>
}

const PHASES: readonly SmokePhase[] = [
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

  const kobatoPort = await pickFreePort()
  const sayakaPort = await pickFreePort()
  const kobatoOrigin = `http://127.0.0.1:${kobatoPort}`
  const sayakaOrigin = `http://127.0.0.1:${sayakaPort}`
  const dirs = await makeTempDirs()
  const databases = smokeDatabases(dirs)
  const configPath = join(dirs.root, 'kobato.config.json')
  const kobatoLog = join(dirs.root, 'kobato.log')
  const sayakaLog = join(dirs.root, 'sayaka.log')
  const ctx: SmokeContext = {
    results: [],
    dirs,
    databases,
    configPath,
    kobatoEntry: kobatoNodeEntry,
    kobatoPort,
    kobatoOrigin,
    sayakaOrigin,
    kobatoLog,
    adminEmail: 'split-smoke@example.com',
    adminPassword: randomBytes(12).toString('hex'),
    kobato: null,
    sayaka: null,
    chrome: null,
    homeHtml: null,
    seededPost: null,
  }
  smokeContext = ctx
  await mkdir(join(dirs.data, 'storage/fonts', SMOKE_FONT_HASH), { recursive: true })
  await writeFile(join(dirs.data, 'storage/fonts', SMOKE_FONT_HASH, 'chunk-001.woff2'), SMOKE_FONT_BYTES)
  await mkdir(join(dirs.data, 'storage/images'), { recursive: true })
  await writeFile(join(dirs.data, 'storage/images/split-smoke.jpg'), SMOKE_STORAGE_BYTES)
  await mkdir(join(dirs.data, 'storage/branding'), { recursive: true })
  await writeFile(join(dirs.data, 'storage/branding/smoke-logo.svg'), SMOKE_SVG_BODY)

  writeLine(`    kobato:  ${kobatoOrigin} (log: ${kobatoLog})`)
  writeLine(`    sayaka:  ${sayakaOrigin} (log: ${sayakaLog})`)
  writeLine(`    temp dir: ${dirs.root}`)

  await runSmokeSuite({
    title: 'split smoke',
    results: ctx.results,
    tempRoot: dirs.root,
    failLogLine: `    logs: ${kobatoLog} / ${sayakaLog}`,
    run: async (ledger) => {
      ledger.track(async () => {
        const current = ctx.kobato
        if (current !== null) {
          await stopServerOrFail(current)
        }
      })
      ledger.track(async () => {
        const current = ctx.sayaka
        if (current !== null) {
          await stopServerOrFail(current)
        }
      })
      await writeKobatoSmokeConfig({ dirs, databases, port: kobatoPort })
      const kobato = await bootKobato(ctx)
      const kobatoGate = await waitForServerHttp(`${kobatoOrigin}/health`, kobato.exitState)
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
      const sayakaGate = await waitForServerHttp(`${sayakaOrigin}/`, sayaka.exitState)
      if (sayakaGate.status !== 303) {
        throw new Error(`expected sayaka / 303 on a fresh instance, got ${sayakaGate.status}`)
      }

      for (const phase of PHASES) {
        writeLine(`\n== ${phase.name} ==`)
        await phase.run(ctx)
      }
    },
  })
}

await runEntry(main)
