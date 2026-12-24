import type { TaskKey } from '@kobato/api/contracts/admin/jobs'

import { TASK_CATALOG, TASK_KEYS } from '@kobato/api/contracts/admin/jobs'
import { describe, expect, it } from 'vitest'

import { __registeredJobsForTests } from '../../../../src/infra/job-registry'
import '../../../../src/bootstrap/analytics-lifecycle'
import '../../../../src/domains/analytics/geoip/scheduler'
import '../../../../src/domains/audit/services/scheduler'
import '../../../../src/domains/auth/token-purge-scheduler'
import '../../../../src/domains/backup/pending-uploads'
import '../../../../src/domains/backup/scheduler'
import '../../../../src/domains/content/scheduled-publish'
import '../../../../src/domains/webmentions/scheduler'
import '../../../../src/infra/cache/kv-maintenance'
import '../../../../src/infra/db/maintenance'
import '../../../../src/infra/uploads/sweep'

describe('job registry — production parity', () => {
  it('carries every scheduled catalog key exactly once under unique job names', () => {
    const jobs = __registeredJobsForTests()

    const names = jobs.map((job) => job.name)
    expect(new Set(names).size).toBe(names.length)

    const onDemand = new Set<TaskKey>(TASK_CATALOG.filter((task) => task.kind === 'on-demand').map((task) => task.key))
    const scheduledKeys = TASK_KEYS.filter((key) => !onDemand.has(key))
    for (const key of scheduledKeys) {
      const carrying = jobs.filter((job) => job.taskKey === key)
      expect(
        carrying.map((job) => job.name),
        `${key} must sit on exactly one registered job`,
      ).toHaveLength(1)
    }
  })
})
