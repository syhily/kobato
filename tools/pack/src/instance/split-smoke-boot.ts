import type { BootedServer } from '@kobato/pack/instance/server-process'
import type { SmokeContext } from '@kobato/pack/instance/split-smoke-context'

import { scrubbedParentEnv } from '@kobato/pack/instance/process'
import { SHUTDOWN_TIMEOUT_MS, bootServerProcess, stopServerProcess } from '@kobato/pack/instance/server-process'

export async function bootNode(
  entry: string,
  args: string[],
  env: Record<string, string>,
  cwd: string,
  port: number,
  logPath: string,
): Promise<BootedServer> {
  return bootServerProcess({
    command: process.execPath,
    args: [entry, ...args],
    cwd,
    env: { ...scrubbedParentEnv(), NODE_ENV: 'production', ...env },
    port,
    logPath,
    flags: 'a',
  })
}

export async function bootKobato(ctx: SmokeContext): Promise<BootedServer> {
  const server = await bootNode(
    ctx.kobatoEntry,
    ['--config', ctx.configPath],
    {},
    ctx.dirs.cwd,
    ctx.kobatoPort,
    ctx.kobatoLog,
  )
  ctx.kobato = server
  return server
}

export async function stopServer(server: BootedServer): Promise<void> {
  if ((await stopServerProcess(server)) === 'timeout') {
    throw new Error(`server on port ${server.port} did not stop within ${SHUTDOWN_TIMEOUT_MS / 1000}s`)
  }
}
