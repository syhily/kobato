import type { PreparedRelease, ReleaseSource, SmokeServer } from '@kobato/pack/instance/release-instance'
import type { SmokeDatabases, TempDirs } from '@kobato/pack/instance/temp'

import { errorMessage, pickFreePort } from '@kobato/pack/instance/process'
import {
  bootSayakaServer,
  bootServer,
  prepareRelease,
  releaseInstanceEnv,
  sayakaInstanceEnv,
  waitForExit,
} from '@kobato/pack/instance/release-instance'
import { relaxRateLimits, seedInstalledInstance } from '@kobato/pack/instance/seed'
import { SHUTDOWN_TIMEOUT_MS, waitForServerHttp } from '@kobato/pack/instance/server-process'
import { stopServerOrFail } from '@kobato/pack/instance/smoke-suite'
import { makeTempDirs, smokeDatabases } from '@kobato/pack/instance/temp'
import bcrypt from 'bcryptjs'
import { randomBytes } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'

export interface SuiteInstance {
  dirs: TempDirs
  databases: SmokeDatabases
  server: SmokeServer
  sayaka: SmokeServer
  serverLogPath: string
  sayakaLogPath: string
  baseUrl: string
  publicBaseUrl: string
  adminEmail: string
  adminPassword: string
  kobato: PreparedRelease
  sayakaRelease: PreparedRelease
}

export interface SuiteInstanceOptions {
  adminEmail: string
  kobato: ReleaseSource
  sayaka: ReleaseSource
  log?: (message: string) => void
}

export interface SuiteBoot {
  server: SmokeServer
  healthResponse: Response
  waitSeconds: string
}

export interface SuiteKobatoBootOptions {
  release: PreparedRelease
  dirs: TempDirs
  env: Record<string, string>
  logPath: string
  port: number
  note: string
  log?: (message: string) => void
  track: (server: SmokeServer) => void
}

export interface SuiteSayakaBootOptions {
  release: PreparedRelease
  env: Record<string, string>
  logPath: string
  port: number
  cwd: string
  note: string
  log?: (message: string) => void
  track: (server: SmokeServer) => void
}

export async function bootSuiteKobato(options: SuiteKobatoBootOptions): Promise<SuiteBoot> {
  const log = options.log ?? ((): void => undefined)
  const server = await bootServer(options.release.releaseDir, options.dirs, options.env, options.logPath, {
    port: options.port,
  })
  options.track(server)
  log(`    waiting for http://127.0.0.1:${options.port}/health (${options.note})`)
  const started = Date.now()
  const healthResponse = await waitForServerHttp(`http://127.0.0.1:${options.port}/health`, server.exitState)
  server.healthResponse = healthResponse
  return { server, healthResponse, waitSeconds: ((Date.now() - started) / 1000).toFixed(1) }
}

export async function bootSuiteSayaka(options: SuiteSayakaBootOptions): Promise<SuiteBoot> {
  const log = options.log ?? ((): void => undefined)
  const server = await bootSayakaServer(options.release.releaseDir, options.env, options.logPath, {
    cwd: options.cwd,
  })
  options.track(server)
  log(`    waiting for http://127.0.0.1:${options.port}/ (${options.note})`)
  const started = Date.now()
  const healthResponse = await waitForServerHttp(`http://127.0.0.1:${options.port}/`, server.exitState)
  server.healthResponse = healthResponse
  return { server, healthResponse, waitSeconds: ((Date.now() - started) / 1000).toFixed(1) }
}

export async function stopSuiteServer(server: SmokeServer): Promise<void> {
  await stopServerOrFail(server)
}

export async function shutdownSuiteServer(server: SmokeServer, label: string): Promise<string> {
  const started = Date.now()
  server.child.kill('SIGTERM')
  const outcome = await waitForExit(server, SHUTDOWN_TIMEOUT_MS)
  const elapsed = ((Date.now() - started) / 1000).toFixed(1)
  if (outcome.timeout) {
    throw new Error(`still running ${SHUTDOWN_TIMEOUT_MS / 1000}s after SIGTERM (sent SIGKILL)`)
  }
  if (outcome.code === 0) {
    return `${label} exit code 0 after ${elapsed}s`
  }
  if (outcome.signal === 'SIGTERM') {
    return `${label} terminated by SIGTERM after ${elapsed}s`
  }
  throw new Error(`unexpected exit: code ${outcome.code ?? 'null'}, signal ${outcome.signal ?? 'none'}`)
}

export async function verifySeededSuite(input: {
  kobato: SmokeServer
  sayaka: SmokeServer
  publicBaseUrl: string
}): Promise<void> {
  const health = await waitForServerHttp(`http://127.0.0.1:${input.kobato.port}/health`, input.kobato.exitState)
  if (health.status !== 200) {
    throw new Error(`expected /health 200 on the seeded instance, got ${health.status}`)
  }
  const home = await waitForServerHttp(`${input.publicBaseUrl}/`, input.sayaka.exitState)
  if (home.status !== 200) {
    throw new Error(`expected sayaka / 200 on the seeded instance, got ${home.status}`)
  }
}

interface SuiteDisposeOptions {
  root: string
  stops: Array<() => Promise<void> | void>
  removeRoot: boolean
  write?: (message: string) => void
}

async function disposeSuite(options: SuiteDisposeOptions): Promise<void> {
  const write = options.write ?? ((message: string) => console.error(message))
  for (let index = options.stops.length - 1; index >= 0; index -= 1) {
    try {
      await options.stops[index]()
    } catch (error) {
      write(`stop failed — ${errorMessage(error)}`)
    }
  }
  if (options.removeRoot) {
    await rm(options.root, { recursive: true, force: true }).catch(() => undefined)
  }
}

export interface SuiteStopOptions {
  removeRoot: boolean
  write?: (message: string) => void
}

export async function stopSuiteInstance(instance: SuiteInstance, options: SuiteStopOptions): Promise<void> {
  const server = instance.server
  const sayaka = instance.sayaka
  await disposeSuite({
    root: instance.dirs.root,
    stops: [() => stopSuiteServer(server), () => stopSuiteServer(sayaka)],
    removeRoot: options.removeRoot,
    write: options.write,
  })
}

export async function bootSuiteInstance(options: SuiteInstanceOptions): Promise<SuiteInstance> {
  const log = options.log ?? ((): void => undefined)
  const dirs = await makeTempDirs()
  const databases = smokeDatabases(dirs)
  const serverLogPath = join(dirs.root, 'kobato.log')
  const sayakaLogPath = join(dirs.root, 'sayaka.log')
  const env = releaseInstanceEnv(dirs, databases)
  const kobatoPort = await pickFreePort()
  const sayakaPort = await pickFreePort()
  const publicBaseUrl = `http://127.0.0.1:${sayakaPort}`
  let kobato: SmokeServer | null = null
  let sayaka: SmokeServer | null = null

  try {
    const kobatoRelease = await prepareRelease(options.kobato, 'kobato', dirs.root)
    const sayakaRelease = await prepareRelease(options.sayaka, 'sayaka', dirs.root)
    log(`    kobato:   ${kobatoRelease.releaseDir} (${kobatoRelease.manifest.version})`)
    log(`    sayaka:   ${sayakaRelease.releaseDir} (${sayakaRelease.manifest.version})`)
    log(`    database: ${databases.database}`)
    log(`    temp dir: ${dirs.root}`)

    const fresh = await bootSuiteKobato({
      release: kobatoRelease,
      dirs,
      env,
      logPath: serverLogPath,
      port: kobatoPort,
      note: `log: ${serverLogPath}`,
      log,
      track: (server) => {
        kobato = server
      },
    })
    const gate = fresh.healthResponse
    if (gate.status !== 303) {
      throw new Error(`expected /health 303 → /admin/setup on a fresh instance, got ${gate.status}`)
    }

    const freshSayaka = await bootSuiteSayaka({
      release: sayakaRelease,
      env: sayakaInstanceEnv(`http://127.0.0.1:${kobatoPort}`, sayakaPort),
      logPath: sayakaLogPath,
      port: sayakaPort,
      cwd: dirs.cwd,
      note: `sayaka install gate; log: ${sayakaLogPath}`,
      log,
      track: (server) => {
        sayaka = server
      },
    })
    const sayakaGate = freshSayaka.healthResponse
    if (
      sayakaGate.status !== 303 ||
      new URL(sayakaGate.headers.get('location') ?? '', publicBaseUrl).pathname !== '/admin/setup'
    ) {
      throw new Error(
        `expected sayaka / 303 → /admin/setup on a fresh instance, got ${sayakaGate.status} location=${sayakaGate.headers.get('location') ?? '(none)'}`,
      )
    }

    await stopSuiteServer(fresh.server)
    kobato = null
    const adminPassword = randomBytes(12).toString('hex')
    await seedInstalledInstance(databases.database, {
      email: options.adminEmail,
      passwordHash: bcrypt.hashSync(adminPassword, 10),
    })
    relaxRateLimits(databases.database)

    const seeded = await bootSuiteKobato({
      release: kobatoRelease,
      dirs,
      env,
      logPath: serverLogPath,
      port: kobatoPort,
      note: 'seeded restart behind the running sayaka',
      log,
      track: (server) => {
        kobato = server
      },
    })
    await verifySeededSuite({
      kobato: seeded.server,
      sayaka: freshSayaka.server,
      publicBaseUrl,
    })

    return {
      dirs,
      databases,
      server: seeded.server,
      sayaka: freshSayaka.server,
      serverLogPath,
      sayakaLogPath,
      baseUrl: `http://127.0.0.1:${kobatoPort}`,
      publicBaseUrl,
      adminEmail: options.adminEmail,
      adminPassword,
      kobato: kobatoRelease,
      sayakaRelease,
    }
  } catch (error) {
    const stoppedKobato = kobato
    const stoppedSayaka = sayaka
    const stops: Array<() => Promise<void>> = []
    if (stoppedKobato !== null) {
      stops.push(() => stopSuiteServer(stoppedKobato))
    }
    if (stoppedSayaka !== null) {
      stops.push(() => stopSuiteServer(stoppedSayaka))
    }
    await disposeSuite({ root: dirs.root, stops, removeRoot: false, write: log })
    log(`    temp dir kept for inspection: ${dirs.root}`)
    throw error
  }
}
