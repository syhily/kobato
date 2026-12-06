import type { CheckFn, CheckResult } from '@kobato/pack/instance/check'
import type { BootedServer } from '@kobato/pack/instance/server-process'
import type { SmokeDatabases, TempDirs } from '@kobato/pack/instance/temp'
import type { ChildProcess } from 'node:child_process'

import { createCheckRunner } from '@kobato/pack/instance/check'
import { writeLine } from '@kobato/pack/instance/process'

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
  kobato: BootedServer | null
  sayaka: BootedServer | null
  chrome: ChildProcess | null
  homeHtml: string | null
  seededPost: SeededPost | null
}

export const check = (ctx: SmokeContext, name: string, fn: CheckFn): Promise<boolean> =>
  createCheckRunner({ results: ctx.results, write: writeLine }).check(name, fn)
