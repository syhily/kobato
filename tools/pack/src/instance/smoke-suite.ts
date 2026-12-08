import type { CheckResult } from '@kobato/pack/instance/check'
import type { SmokeDatabases, TempDirs } from '@kobato/pack/instance/temp'

import { errorMessage, writeLine } from '@kobato/pack/instance/process'
import { SHUTDOWN_TIMEOUT_MS, stopServerProcess, type BootedServer } from '@kobato/pack/instance/server-process'
import { randomBytes } from 'node:crypto'
import { rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'

export interface KobatoSmokeConfig {
  server: { host: string; port: number; loggingLevel: string }
  security: { sessionSecret: string; encryptionKey: string; trustedProxies: string[] }
  storage: { data: string; database: string; analyticsDatabase: string; defaultFont: string }
}

export interface KobatoSmokeConfigInput {
  dirs: TempDirs
  databases: SmokeDatabases
  port: number
}

export function buildKobatoSmokeConfig(input: KobatoSmokeConfigInput): KobatoSmokeConfig {
  return {
    server: { host: '127.0.0.1', port: input.port, loggingLevel: 'info' },
    security: {
      sessionSecret: randomBytes(48).toString('hex'),
      encryptionKey: randomBytes(48).toString('hex'),
      trustedProxies: [],
    },
    storage: {
      data: input.dirs.data,
      database: input.databases.database,
      analyticsDatabase: input.databases.analytics,
      defaultFont: '',
    },
  }
}

export async function writeKobatoSmokeConfig(input: KobatoSmokeConfigInput): Promise<string> {
  const configPath = join(input.dirs.root, 'kobato.config.json')
  await writeFile(configPath, `${JSON.stringify(buildKobatoSmokeConfig(input), null, 2)}\n`, { mode: 0o600 })
  return configPath
}

export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message)
  }
}

export async function stopServerOrFail(server: BootedServer): Promise<void> {
  if ((await stopServerProcess(server)) === 'timeout') {
    throw new Error(`server on port ${server.port} did not stop within ${SHUTDOWN_TIMEOUT_MS / 1000}s`)
  }
}

export async function stopServersOrFail(servers: readonly (BootedServer | null)[]): Promise<void> {
  const failures: string[] = []
  for (const server of servers) {
    if (server !== null && !server.exitState.exited) {
      await stopServerOrFail(server).catch((error: unknown) => {
        failures.push(errorMessage(error))
      })
    }
  }
  if (failures.length > 0) {
    throw new Error(failures.join('; '))
  }
}

export interface SmokeStopLedger {
  track(stop: () => Promise<void> | void): void
}

export interface SmokeSuiteRunOptions {
  title: string
  results: CheckResult[]
  tempRoot: string | null
  failLogLine?: string
  onFailure?: () => Promise<void> | void
  write?: (message: string) => void
  run: (ledger: SmokeStopLedger) => Promise<void>
}

export async function runSmokeSuite(options: SmokeSuiteRunOptions): Promise<void> {
  const write = options.write ?? writeLine
  const stops: Array<() => Promise<void> | void> = []
  const ledger: SmokeStopLedger = {
    track: (stop) => {
      stops.push(stop)
    },
  }
  let failed = false
  try {
    await options.run(ledger)
  } catch (error) {
    failed = true
    const detail = errorMessage(error)
    options.results.push({ name: 'boot', ok: false, detail })
    write(`  FAIL  boot — ${detail}`)
  } finally {
    for (let index = stops.length - 1; index >= 0; index -= 1) {
      try {
        await stops[index]()
      } catch (error) {
        write(`stop failed — ${errorMessage(error)}`)
      }
    }
    if (options.tempRoot !== null) {
      if (failed || options.results.some((result) => !result.ok)) {
        write(`    temp dir kept for inspection: ${options.tempRoot}`)
      } else {
        await rm(options.tempRoot, { recursive: true, force: true }).catch(() => undefined)
      }
    }
  }
  const failures = options.results.filter((result) => !result.ok)
  write(`\n${options.title}: ${options.results.length - failures.length}/${options.results.length} checks passed`)
  if (failures.length > 0) {
    if (options.failLogLine !== undefined) {
      write(options.failLogLine)
    }
    if (options.onFailure !== undefined) {
      try {
        await options.onFailure()
      } catch (error) {
        write(`  FAIL  failure hook — ${errorMessage(error)}`)
      }
    }
    process.exitCode = 1
  }
}
