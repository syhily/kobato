import { fail } from '@kobato/pack/instance/process'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { spawnSync } from 'node:child_process'

interface RunOptions {
  env?: NodeJS.ProcessEnv
  cwd?: string
}

const NEEDS_SHELL = process.platform === 'win32'

export function run(command: string, args: string[], options: RunOptions = {}): void {
  const result = spawnSync(command, args, { cwd: REPO_ROOT, stdio: 'inherit', shell: NEEDS_SHELL, ...options })
  if (result.error) {
    fail(`Failed to spawn ${command}: ${result.error.message}`)
  }
  if (result.status !== 0) {
    fail(`Command failed with exit code ${result.status ?? 'unknown'}: ${command} ${args.join(' ')}`)
  }
}

export function capture(command: string, args: string[], options: RunOptions = {}): string {
  const result = spawnSync(command, args, { cwd: REPO_ROOT, encoding: 'utf-8', shell: NEEDS_SHELL, ...options })
  if (result.error || result.status !== 0) {
    fail(`Command failed: ${command} ${args.join(' ')}${result.stderr ? `\n${result.stderr}` : ''}`)
  }
  return result.stdout
}
