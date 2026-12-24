import type { Database } from '@kobato/db/sqlite/database'

import { readDevHostFlag, writeDevHostFlag } from '@kobato/server/infra/dev-host-state'

export interface BootStepContext {
  db: Database
}

export interface BootStep {
  readonly name: string
  readonly once?: boolean
  readonly run: (ctx: BootStepContext) => Promise<void> | void
}

const BOOT_STEPS_RAN = 'bootStepsRan'

export async function runBootSteps(steps: readonly BootStep[], ctx: BootStepContext): Promise<string[]> {
  const oncePending = !readDevHostFlag(BOOT_STEPS_RAN)
  const executed: string[] = []
  for (const step of steps) {
    if (step.once === true && !oncePending) {
      continue
    }
    executed.push(step.name)
    await step.run(ctx)
  }
  if (oncePending) {
    writeDevHostFlag(BOOT_STEPS_RAN, true)
  }
  return executed
}
