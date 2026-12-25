import type { TaskKey } from '@kobato/api/contracts/admin/jobs'

import { TASK_CATALOG, TASK_KEYS } from '@kobato/api/contracts/admin/jobs'
import { BUILTIN_JOBS } from '@kobato/server/bootstrap/jobs-catalog'
import { describe, expect, it } from 'vitest'

describe('BUILTIN_JOBS production parity (pure declarative catalog)', () => {
  it('carries every scheduled catalog key exactly once under unique job names without import side effects', () => {
    const names = BUILTIN_JOBS.map((job) => job.name)
    expect(new Set(names).size).toBe(names.length)

    const onDemand = new Set<TaskKey>(TASK_CATALOG.filter((task) => task.kind === 'on-demand').map((task) => task.key))
    const scheduledKeys = TASK_KEYS.filter((key) => !onDemand.has(key))
    for (const key of scheduledKeys) {
      const carrying = BUILTIN_JOBS.filter((job) => job.task?.key === key)
      expect(
        carrying.map((job) => job.name),
        `${key} must sit on exactly one job definition`,
      ).toHaveLength(1)
    }
  })
})
