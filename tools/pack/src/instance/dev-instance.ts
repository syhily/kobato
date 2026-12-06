import type { BootedServer } from '@kobato/pack/instance/server-process'

import { scrubbedParentEnv, sleep } from '@kobato/pack/instance/process'
import { bootServerProcess, stopServerProcess } from '@kobato/pack/instance/server-process'
import { randomBytes } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const BOOT_TIMEOUT_MS = 120_000
const POLL_INTERVAL_MS = 400
const HEALTH_FETCH_TIMEOUT_MS = 1_500
const KOBATO_PACKAGE = 'kobato'
const SAYAKA_PACKAGE = 'sayaka'

export interface BootKobatoDevServerOptions {
  repoRoot: string
  configPath: string
  port: number
  logPath: string
}

export interface BootSayakaDevServerOptions {
  repoRoot: string
  port: number
  kobatoRpcUrl: string
  logPath: string
}

export async function writeDevConfig(path: string, port: number, dataDir: string): Promise<void> {
  const config = {
    server: { host: '127.0.0.1', port, loggingLevel: 'info' },
    security: {
      sessionSecret: randomBytes(48).toString('hex'),
      encryptionKey: randomBytes(48).toString('hex'),
      trustedProxies: [],
    },
    storage: { data: dataDir, database: '', analyticsDatabase: '', defaultFont: '' },
  }
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 })
}

function spawnDevServer(
  repoRoot: string,
  packageName: string,
  script: string,
  port: number,
  env: Record<string, string>,
  logPath: string,
): Promise<BootedServer> {
  return bootServerProcess({
    command: 'pnpm',
    args: [
      '--filter',
      packageName,
      'run',
      script,
      '--host',
      '127.0.0.1',
      '--port',
      String(port),
      '--strictPort',
      '--logLevel',
      'warn',
    ],
    cwd: repoRoot,
    env: {
      ...scrubbedParentEnv({ drop: ['VITEST', 'NODE_ENV'] }),
      CI: '',
      ...env,
    },
    port,
    logPath,
    flags: 'w',
  })
}

async function waitForDevServer(server: BootedServer, probePath: string): Promise<BootedServer> {
  const deadline = Date.now() + BOOT_TIMEOUT_MS
  while (Date.now() < deadline) {
    if (server.exitState.exited) {
      throw new Error(`DEV server exited during boot (code ${server.exitState.code}); see ${server.logPath}`)
    }
    try {
      const res = await fetch(`http://127.0.0.1:${server.port}${probePath}`, {
        signal: AbortSignal.timeout(HEALTH_FETCH_TIMEOUT_MS),
      })
      if (res.status === 200 || res.status === 303) {
        return server
      }
    } catch {}
    await sleep(POLL_INTERVAL_MS)
  }
  throw new Error(`DEV server did not answer ${probePath} within ${BOOT_TIMEOUT_MS / 1000}s; see ${server.logPath}`)
}

export async function bootKobatoDevServer(options: BootKobatoDevServerOptions): Promise<BootedServer> {
  const server = await spawnDevServer(
    options.repoRoot,
    KOBATO_PACKAGE,
    'dev',
    options.port,
    { KOBATO_CONFIG_FILE: options.configPath },
    options.logPath,
  )
  return waitForDevServer(server, '/health')
}

export async function bootSayakaDevServer(options: BootSayakaDevServerOptions): Promise<BootedServer> {
  const server = await spawnDevServer(
    options.repoRoot,
    SAYAKA_PACKAGE,
    'dev',
    options.port,
    {
      SAYAKA_HOST: '127.0.0.1',
      SAYAKA_PORT: String(options.port),
      SAYAKA_KOBATO_RPC_URL: options.kobatoRpcUrl,
    },
    options.logPath,
  )
  return waitForDevServer(server, '/')
}

export async function stopDevServer(server: BootedServer, timeoutMs: number): Promise<'stopped' | 'timeout'> {
  return stopServerProcess(server, timeoutMs)
}
