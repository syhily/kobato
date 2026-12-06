import type { Database } from '@kobato/db/sqlite/database'

import { findNextWebmentionInboxDueAt } from '@kobato/db/sqlite/operations/engagement/webmention-inbox'
import { findNextWebmentionOutboxDueAt } from '@kobato/db/sqlite/operations/engagement/webmention-outbox'
import { findNextWebmentionReverifyDueAt } from '@kobato/db/sqlite/operations/engagement/webmention-verification'
import { runWebmentionInboxBatch } from '@kobato/server/domains/webmentions/inbox'
import { runWebmentionOutboxBatch } from '@kobato/server/domains/webmentions/outbox'
import { runWebmentionReverifyBatch } from '@kobato/server/domains/webmentions/reverify'
import { jobDb, registerJob, rescheduleJob } from '@kobato/server/infra/job-registry'
import { getLogger } from '@kobato/server/infra/logger'

export const WEBMENTION_MIN_DELAY_MS = 1_000

interface QueueJobRow {
  name: string
  task: { key: string }
  findNextDueAt: (db: Database) => Date | 'now' | null
  runBatch: (db: Database) => Promise<number>
}

function registerQueueJob(row: QueueJobRow): void {
  const log = getLogger(`${row.name}-scheduler`)
  const label = `Webmention ${row.name.slice('webmentions.'.length)}`

  registerJob({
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
}

registerQueueJob({
  name: 'webmentions.inbox',
  task: { key: 'webmention-inbox' },
  findNextDueAt: findNextWebmentionInboxDueAt,
  runBatch: runWebmentionInboxBatch,
})

registerQueueJob({
  name: 'webmentions.outbox',
  task: { key: 'webmention-outbox' },
  findNextDueAt: findNextWebmentionOutboxDueAt,
  runBatch: runWebmentionOutboxBatch,
})

registerQueueJob({
  name: 'webmentions.reverify',
  task: { key: 'webmention-reverify' },
  findNextDueAt: findNextWebmentionReverifyDueAt,
  runBatch: runWebmentionReverifyBatch,
})

export function rescheduleWebmentionInbox(): void {
  rescheduleJob('webmentions.inbox')
}

export function rescheduleWebmentionOutbox(): void {
  rescheduleJob('webmentions.outbox')
}
