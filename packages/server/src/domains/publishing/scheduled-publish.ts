import type { JobDefinition, JobScheduler } from '@kobato/server/infra/job-scheduler'

import { findNextScheduledPublishAt } from '@kobato/db/sqlite/operations/content/post-schedule'
import { invalidateContent } from '@kobato/server/domains/publishing/service'
import { getActiveRuntime } from '@kobato/server/infra/active-runtime'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('content.scheduled-publish')

export const scheduledPublishJobDefinition: JobDefinition = {
  name: 'content.scheduled-publish',
  task: { key: 'scheduled-publish', recordHistory: true },
  nextDelayMs: ({ db }) => {
    const next = findNextScheduledPublishAt(db)
    if (next === null) {
      return null
    }
    return Math.max(next.getTime() - Date.now(), 0)
  },
  run: () => {
    invalidateContent({ entity: 'post' })
    invalidateContent({ entity: 'page' })
    log.info('Scheduled publish reached; public caches invalidated')
  },
}

export function rescheduleScheduledPublish(jobs?: Pick<JobScheduler, 'reschedule'>): void {
  ;(jobs ?? getActiveRuntime()?.jobs)?.reschedule('content.scheduled-publish')
}
