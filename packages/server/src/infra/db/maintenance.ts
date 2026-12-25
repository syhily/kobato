import type { DatabaseHandle } from '@kobato/db/sqlite/database'
import type { JobDefinition } from '@kobato/server/infra/job-scheduler'

import { pruneNotifications } from '@kobato/db/sqlite/operations/engagement/notification'
import { runSqlitePragmaMaintenance } from '@kobato/db/sqlite/operations/system/maintenance'
import { pruneJobRuns } from '@kobato/server/infra/db/job-run-recorder'
import { nextDailyMaintenanceDelayMs } from '@kobato/server/infra/job-timing'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('db.maintenance')

export function runDbMaintenance(handle: DatabaseHandle): void {
  try {
    const { before, after } = runSqlitePragmaMaintenance(handle)
    const db = handle.db
    const jobRunsPruned = pruneJobRuns(db)
    const { recipientsPruned: notificationRecipientsPruned, notificationsPruned } = pruneNotifications(db)
    log.info('database maintenance completed', {
      pagesBefore: before.pageCount,
      pagesAfter: after.pageCount,
      freelistBefore: before.freelistCount,
      freelistAfter: after.freelistCount,
      jobRunsPruned,
      notificationRecipientsPruned,
      notificationsPruned,
    })
  } catch (error) {
    log.error('database maintenance failed', { error: error instanceof Error ? error.message : String(error) })
  }
}

export const dbMaintenanceJob: JobDefinition = {
  name: 'db.maintenance',
  task: { key: 'db-maintenance', recordHistory: true },
  nextDelayMs: ({ settings }) => nextDailyMaintenanceDelayMs(settings.bundle()?.siteIdentity?.timeZone ?? 'UTC'),
  run: ({ handle }) => {
    runDbMaintenance(handle)
  },
}
