import type { JobRunRow } from '@kobato/db/sqlite/operations/system/job-run'

import {
  TASK_CATALOG,
  type JobHistoryOutput,
  type JobRunDto,
  type JobSummaryDto,
  type JobsListDto,
} from '@kobato/api/contracts/admin/jobs'
import { hasMoreAfterOffset } from '@kobato/api/floor/catalog/listing'
import { adminJobsContract } from '@kobato/api/rpc/admin/jobs'
import { queueTaskStats } from '@kobato/server/domains/engagement/webmentions/queue-stats'
import { getStorageMigrationStatus } from '@kobato/server/domains/media/storage/s3-migration'
import { implementForAccess } from '@kobato/server/http/orpc-base'
import { latestJobRunsByTask, listJobRuns } from '@kobato/server/infra/db/job-run-recorder'
import { getSchedulerTaskState } from '@kobato/server/infra/job-registry'

const impl = implementForAccess(adminJobsContract, 'admin')

function toJobRunDto(row: JobRunRow): JobRunDto {
  return {
    id: row.id,
    taskKey: row.taskKey,
    trigger: row.trigger,
    status: row.status,
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
    durationMs: row.durationMs,
    error: row.error,
  }
}

const list = impl.list.handler(async ({ context }): Promise<JobsListDto> => {
  const latestRuns = latestJobRunsByTask()
  const tasks: JobSummaryDto[] = []
  for (const task of TASK_CATALOG) {
    const live = getSchedulerTaskState(task.key)
    const lastRun = latestRuns.get(task.key)
    tasks.push({
      taskKey: task.key,
      label: task.label,
      description: task.description,
      kind: task.kind,
      group: task.group,
      scheduleHint: task.scheduleHint,
      liveState:
        live === null
          ? null
          : { suspended: live.suspended, nextRunAt: live.nextRunAt?.toISOString() ?? null, running: live.running },
      lastRun: lastRun === undefined ? null : toJobRunDto(lastRun),
      queue: await queueTaskStats(context.db, task.key),
    })
  }
  return { tasks, storageMigration: await getStorageMigrationStatus(context.db) }
})

const history = impl.history.handler(async ({ input }): Promise<JobHistoryOutput> => {
  const { items, total } = listJobRuns({ taskKey: input.taskKey, offset: input.offset, limit: input.limit })
  return { items: items.map(toJobRunDto), total, hasMore: hasMoreAfterOffset(input.offset, items.length, total) }
})

export const adminJobsRouter = impl.router({ list, history })
