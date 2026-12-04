import { RELEASE_LAYOUT } from '@kobato/server/infra/distribution/layout'
import { RELEASE_STORE, type ReleaseStore } from '@kobato/server/infra/distribution/release-store'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'

export const MANAGED_SERVICES_ENV = 'KOBATO_SERVICES'

const SYSTEMCTL_TIMEOUT_MS = 30_000

export interface RestartContext {
  store: ReleaseStore | null
}

export function managedServices(env: NodeJS.ProcessEnv = process.env): string[] {
  return (env[MANAGED_SERVICES_ENV] ?? '').split(/\s+/).filter((service) => service !== '')
}

export type ExecFile = (file: string, args: readonly string[]) => Promise<unknown>

const defaultExecFile: ExecFile = (file, args) =>
  promisify(execFile)(file, [...args], { timeout: SYSTEMCTL_TIMEOUT_MS })

export async function restartManagedServices(
  services: readonly string[],
  execFile: ExecFile = defaultExecFile,
): Promise<boolean> {
  if (services.length === 0) {
    return false
  }
  const privileged = process.getuid?.() === 0
  try {
    if (privileged) {
      await execFile('systemctl', ['restart', ...services])
    } else {
      await execFile('sudo', ['-n', 'systemctl', 'restart', ...services])
    }
    return true
  } catch {
    return false
  }
}

export function respawnArgs(context: RestartContext, argv: readonly string[] = process.argv): string[] {
  if (context.store === null) {
    return argv.slice(1)
  }
  const entry = join(context.store.root, RELEASE_STORE.currentLink, RELEASE_LAYOUT.serverCli)
  return [entry, ...argv.slice(2)]
}
