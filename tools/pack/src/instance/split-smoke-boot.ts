import type { BootedServer } from '@kobato/pack/instance/server-process'
import type { SmokeContext } from '@kobato/pack/instance/split-smoke-context'

import { scrubbedParentEnv } from '@kobato/pack/instance/process'
import { bootServerProcess } from '@kobato/pack/instance/server-process'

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
