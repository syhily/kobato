import type { TaskKey } from '@kobato/api/contracts/admin/jobs'

import { TASK_CATALOG, TASK_KEYS } from '@kobato/api/contracts/admin/jobs'
import { listRegisteredJobs } from '@kobato/server/infra/job-registry'
import { describe, expect, it } from 'vitest'
import '@kobato/server/bootstrap/analytics-lifecycle'
import '@kobato/server/bootstrap/schedulers/geoip-update-scheduler'
import '@kobato/server/bootstrap/schedulers/audit-scheduler'
import '@kobato/server/domains/identity/token-purge-scheduler'
import '@kobato/server/domains/engagement/likes'
import '@kobato/server/domains/backup/pending-uploads'
import '@kobato/server/bootstrap/schedulers/backup-scheduler'
import '@kobato/server/domains/publishing/scheduled-publish'
import '@kobato/server/bootstrap/schedulers/webmentions-scheduler'
import '@kobato/server/infra/cache/kv-maintenance'
import '@kobato/server/infra/db/maintenance'
import '@kobato/server/infra/uploads/staged-uploads'

describe('job registry — production parity', () => {
  it('carries every scheduled catalog key exactly once under unique job names', () => {
    const jobs = listRegisteredJobs()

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
