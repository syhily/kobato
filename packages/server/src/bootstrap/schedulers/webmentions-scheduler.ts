import type { Database } from '@kobato/db/sqlite/database'

import { findNextWebmentionInboxDueAt } from '@kobato/db/sqlite/operations/engagement/webmention-inbox'
import { findNextWebmentionOutboxDueAt } from '@kobato/db/sqlite/operations/engagement/webmention-outbox'
import { findNextWebmentionReverifyDueAt } from '@kobato/db/sqlite/operations/engagement/webmention-verification'
import { runWebmentionInboxBatch } from '@kobato/server/domains/engagement/webmentions/inbox'
import { runWebmentionOutboxBatch } from '@kobato/server/domains/engagement/webmentions/outbox'
import { runWebmentionReverifyBatch } from '@kobato/server/domains/engagement/webmentions/reverify'
import { jobDb, registerJob, type JobHandle, type ScheduledJobTask } from '@kobato/server/infra/job-registry'
import { getLogger } from '@kobato/server/infra/logger'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'

export const WEBMENTION_MIN_DELAY_MS = 1_000

interface QueueJobRow {
  name: string
  task: ScheduledJobTask
  findNextDueAt: (db: Database) => Date | 'now' | null
  runBatch: (db: Database) => Promise<number>
}

function registerQueueJob(row: QueueJobRow): JobHandle {
  const log = getLogger(`${row.name}-scheduler`)
  const label = `Webmention ${row.name.slice('webmentions.'.length)}`

  const jobHandle = registerJob({
    name: row.name,
    task: row.task,
    nextDelayMs: () => {
      const due = row.findNextDueAt(jobDb())
      if (due === null) {
        return null
      }
      if (due === 'now') {
        return WEBMENTION_MIN_DELAY_MS
      }
      return Math.max(due.getTime() - Date.now(), WEBMENTION_MIN_DELAY_MS)
    },
    run: async () => {
      const processed = await row.runBatch(jobDb())
      if (processed > 0) {
        log.info('Webmention batch processed', { label, processed })
      }
    },
  })
  return jobHandle
}

const inboxJob = registerQueueJob({
  name: 'webmentions.inbox',
  task: { key: 'webmention-inbox' },
  findNextDueAt: findNextWebmentionInboxDueAt,
  runBatch: (db) => runWebmentionInboxBatch(db, getBlogSettingsBundleSync()),
})

const outboxJob = registerQueueJob({
  name: 'webmentions.outbox',
  task: { key: 'webmention-outbox' },
  findNextDueAt: findNextWebmentionOutboxDueAt,
  runBatch: (db) => runWebmentionOutboxBatch(db, getBlogSettingsBundleSync()?.siteIdentity?.website ?? ''),
})

const reverifyJob = registerQueueJob({
  name: 'webmentions.reverify',
  task: { key: 'webmention-reverify' },
  findNextDueAt: findNextWebmentionReverifyDueAt,
  runBatch: (db) => runWebmentionReverifyBatch(db, getBlogSettingsBundleSync()?.siteIdentity?.website ?? ''),
})

export function rescheduleWebmentionInbox(): void {
  inboxJob.reschedule()
}

export function rescheduleWebmentionOutbox(): void {
  outboxJob.reschedule()
}

export function rescheduleWebmentionReverify(): void {
  reverifyJob.reschedule()
}
