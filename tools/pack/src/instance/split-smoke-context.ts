import type { ExitState } from '@kobato/pack/instance/process'
import type { SmokeDatabases, TempDirs } from '@kobato/pack/instance/temp'
import type { ChildProcess } from 'node:child_process'

import { writeLine } from '@kobato/pack/instance/process'

export interface CheckResult {
  name: string
  ok: boolean
  detail: string
}

export interface RunningServer {
  child: ChildProcess
  exitState: ExitState
  port: number
  logPath: string
}

export interface SeededPost {
  id: string
  slug: string
  title: string
  scopedSlug: string
  categorySlug: string
  tagSlug: string
}

export interface SmokeContext {
  results: CheckResult[]
  dirs: TempDirs
  databases: SmokeDatabases
  configPath: string
  kobatoEntry: string
  kobatoPort: number
  kobatoOrigin: string
  sayakaOrigin: string
  kobatoLog: string
  adminEmail: string
  adminPassword: string
  kobato: RunningServer | null
  sayaka: RunningServer | null
  chrome: ChildProcess | null
  homeHtml: string | null
  seededPost: SeededPost | null
}

export async function check(
  ctx: SmokeContext,
  name: string,
  fn: () => string | undefined | Promise<string | undefined>,
): Promise<boolean> {
  try {
    const detail = (await fn()) ?? ''
    ctx.results.push({ name, ok: true, detail })
    writeLine(`  PASS  ${name}${detail === '' ? '' : ` — ${detail}`}`)
    return true
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    ctx.results.push({ name, ok: false, detail })
    writeLine(`  FAIL  ${name} — ${detail}`)
    return false
  }
}
