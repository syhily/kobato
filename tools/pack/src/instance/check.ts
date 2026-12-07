import { errorMessage } from '@kobato/pack/instance/process'

export interface CheckResult {
  name: string
  ok: boolean
  detail: string
}

export type CheckFn = () => string | undefined | Promise<string | undefined>

export interface CheckRunner {
  check: (name: string, fn: CheckFn) => Promise<boolean>
}

export interface CheckRunnerOptions {
  results: CheckResult[]
  write: (message: string) => void
}

export function createCheckRunner({ results, write }: CheckRunnerOptions): CheckRunner {
  async function check(name: string, fn: CheckFn): Promise<boolean> {
    try {
      const detail = (await fn()) ?? ''
      results.push({ name, ok: true, detail })
      write(`  PASS  ${name}${detail === '' ? '' : ` — ${detail}`}`)
      return true
    } catch (error) {
      const detail = errorMessage(error)
      results.push({ name, ok: false, detail })
      write(`  FAIL  ${name} — ${detail}`)
      return false
    }
  }
  return { check }
}
