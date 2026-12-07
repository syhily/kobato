import type { ExitState } from '@kobato/pack/instance/process'
import type { ChildProcess } from 'node:child_process'
import type { WriteStream } from 'node:fs'

import { fetchManual, raceChildExit, sleep, watchChildExit } from '@kobato/pack/instance/process'
import { spawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'

export const SHUTDOWN_TIMEOUT_MS = 15_000
export const BOOT_TIMEOUT_MS = 90_000

const POLL_INTERVAL_MS = 500

export interface BootedServer {
  child: ChildProcess
  exitState: ExitState
  port: number
  logPath: string
  logStream: WriteStream
  logClosed: Promise<void>
}

export interface BootServerProcessOptions {
  command: string
  args: string[]
  cwd: string
  env: Record<string, string>
  port: number
  logPath: string
  flags?: string
}

export async function bootServerProcess(options: BootServerProcessOptions): Promise<BootedServer> {
  const logStream = createWriteStream(options.logPath, { flags: options.flags ?? 'w' })
  const logClosed = new Promise<void>((resolve) => logStream.once('close', resolve))
  const child = spawn(options.command, options.args, {
    cwd: options.cwd,
    env: options.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout?.pipe(logStream)
  child.stderr?.pipe(logStream)
  return {
    child,
    exitState: watchChildExit(child),
    port: options.port,
    logPath: options.logPath,
    logStream,
    logClosed,
  }
}

export async function stopServerProcess(
  server: BootedServer,
  timeoutMs: number = SHUTDOWN_TIMEOUT_MS,
): Promise<'stopped' | 'timeout'> {
  if (server.exitState.exited) {
    return 'stopped'
  }
  server.child.kill('SIGTERM')
  const outcome = await raceChildExit(server.child, server.exitState, timeoutMs)
  return outcome.timeout ? 'timeout' : 'stopped'
}

export async function waitForLogClose(server: BootedServer, timeoutMs = 2_000): Promise<void> {
  let timer: NodeJS.Timeout | undefined
  const timedOut = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, timeoutMs)
  })
  try {
    await Promise.race([server.logClosed, timedOut])
  } finally {
    clearTimeout(timer)
  }
}

export async function waitForServerHttp(url: string, exitState: ExitState): Promise<Response> {
  const deadline = Date.now() + BOOT_TIMEOUT_MS
  let lastError = 'no attempt completed'
  while (Date.now() < deadline) {
    if (exitState.exited) {
      throw new Error(
        `server exited during boot (code ${exitState.code ?? 'null'}, signal ${exitState.signal ?? 'none'})`,
      )
    }
    try {
      return await fetchManual(url)
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
      await sleep(POLL_INTERVAL_MS)
    }
  }
  throw new Error(`no HTTP response within ${BOOT_TIMEOUT_MS / 1000}s (last error: ${lastError})`)
}
