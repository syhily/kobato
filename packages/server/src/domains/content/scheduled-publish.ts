import { findNextScheduledPublishAt } from '@kobato/db/sqlite/operations/content/post-schedule'

import { jobDb, registerJob } from '../../infra/job-registry'
import { getLogger } from '../../infra/logger'
import { invalidateContent } from './invalidate'

const log = getLogger('content.scheduled-publish')

function nextScheduledPublishDelayMs(): number | null {
  const next = findNextScheduledPublishAt(jobDb())
  if (next === null) {
    return null
  }
  return Math.max(next.getTime() - Date.now(), 0)
}

function runScheduledPublish(): void {
  invalidateContent({ entity: 'post' })
  invalidateContent({ entity: 'page' })
  log.info('Scheduled publish reached; public caches invalidated')
}

const scheduledPublishJob = registerJob({
  name: 'content.scheduled-publish',
  task: { key: 'scheduled-publish', recordHistory: true },
  nextDelayMs: nextScheduledPublishDelayMs,
  run: runScheduledPublish,
})

export function rescheduleScheduledPublish(): void {
  scheduledPublishJob.reschedule()
}
