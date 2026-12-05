import type { RunningServer, SmokeContext } from '@kobato/pack/instance/split-smoke-context'

import { raceChildExit, scrubbedParentEnv, watchChildExit } from '@kobato/pack/instance/process'
import { spawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'

export const SHUTDOWN_TIMEOUT_MS = 15_000

export async function bootNode(
  entry: string,
  args: string[],
  env: Record<string, string>,
  cwd: string,
  port: number,
  logPath: string,
): Promise<RunningServer> {
  const logStream = createWriteStream(logPath, { flags: 'a' })
  const child = spawn(process.execPath, [entry, ...args], {
    cwd,
    env: { ...scrubbedParentEnv(), NODE_ENV: 'production', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout?.pipe(logStream)
  child.stderr?.pipe(logStream)
  return { child, exitState: watchChildExit(child), port, logPath }
}

export async function bootKobato(ctx: SmokeContext): Promise<RunningServer> {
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

export async function stopServer(server: RunningServer): Promise<void> {
  if (server.exitState.exited) {
    return
  }
  server.child.kill('SIGTERM')
  const outcome = await raceChildExit(server.child, server.exitState, SHUTDOWN_TIMEOUT_MS)
  if (outcome.timeout) {
    throw new Error(`server on port ${server.port} did not stop within ${SHUTDOWN_TIMEOUT_MS / 1000}s`)
  }
}
