import { describe, expect, it } from 'vitest'

import { BOOT_STEPS } from '../../../../../src/bootstrap/start-kobato'

function stepIndex(name: string): number {
  const index = BOOT_STEPS.findIndex((step) => step.name === name)
  if (index === -1) {
    throw new Error(`boot step '${name}' is missing from BOOT_STEPS`)
  }
  return index
}

describe('server boot — observability sync runs after settings hydration', () => {
  it('hydrates settings before syncing the runtime', () => {
    expect(stepIndex('settings-hydration')).toBeLessThan(stepIndex('observability-runtime'))
  })
})
