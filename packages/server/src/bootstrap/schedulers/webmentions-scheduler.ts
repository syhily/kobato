import type { Database } from '@kobato/db/sqlite/database'
import type { JobDefinition, ScheduledJobTask } from '@kobato/server/infra/job-scheduler'
import type { SettingsReader } from '@kobato/server/infra/settings-store'

import { findNextWebmentionInboxDueAt } from '@kobato/db/sqlite/operations/engagement/webmention-inbox'
import { findNextWebmentionOutboxDueAt } from '@kobato/db/sqlite/operations/engagement/webmention-outbox'
import { findNextWebmentionReverifyDueAt } from '@kobato/db/sqlite/operations/engagement/webmention-verification'
import { runWebmentionInboxBatch } from '@kobato/server/domains/engagement/webmentions/inbox'
import { runWebmentionOutboxBatch } from '@kobato/server/domains/engagement/webmentions/outbox'
import { runWebmentionReverifyBatch } from '@kobato/server/domains/engagement/webmentions/reverify'
import { getActiveRuntime } from '@kobato/server/infra/active-runtime'
import { getLogger } from '@kobato/server/infra/logger'

export const WEBMENTION_MIN_DELAY_MS = 1_000

interface QueueJobSpec {
  name: string
  task: ScheduledJobTask
  findNextDueAt: (db: Database) => Date | 'now' | null
  runBatch: (db: Database, settings: SettingsReader) => Promise<number>
}

function buildQueueJobDefinition(spec: QueueJobSpec): JobDefinition {
  const log = getLogger(`${spec.name}-scheduler`)
  const label = `Webmention ${spec.name.slice('webmentions.'.length)}`
  return {
    name: spec.name,
    task: spec.task,
    nextDelayMs: ({ db }) => {
      const due = spec.findNextDueAt(db)
      if (due === null) {
        return null
      }
      if (due === 'now') {
        return WEBMENTION_MIN_DELAY_MS
      }
      return Math.max(due.getTime() - Date.now(), WEBMENTION_MIN_DELAY_MS)
    },
    run: async ({ db, settings }) => {
      const processed = await spec.runBatch(db, settings)
      if (processed > 0) {
        log.info('Webmention batch processed', { label, processed })
      }
    },
  }
}

export const webmentionsInboxJobDefinition = buildQueueJobDefinition({
  name: 'webmentions.inbox',
  task: { key: 'webmention-inbox' },
  findNextDueAt: findNextWebmentionInboxDueAt,
  runBatch: (db, settings) => runWebmentionInboxBatch(db, settings.bundle()),
})

export const webmentionsOutboxJobDefinition = buildQueueJobDefinition({
  name: 'webmentions.outbox',
  task: { key: 'webmention-outbox' },
  findNextDueAt: findNextWebmentionOutboxDueAt,
  runBatch: (db, settings) => runWebmentionOutboxBatch(db, settings.bundle()?.siteIdentity?.website ?? ''),
})

export const webmentionsReverifyJobDefinition = buildQueueJobDefinition({
  name: 'webmentions.reverify',
  task: { key: 'webmention-reverify' },
  findNextDueAt: findNextWebmentionReverifyDueAt,
  runBatch: (db, settings) => runWebmentionReverifyBatch(db, settings.bundle()?.siteIdentity?.website ?? ''),
})

export function rescheduleWebmentionOutbox(
  scheduler?: Pick<import('@kobato/server/infra/job-scheduler').JobScheduler, 'reschedule'>,
): void {
  ;(scheduler ?? getActiveRuntime()?.jobs)?.reschedule('webmentions.outbox')
}

export function rescheduleWebmentionReverify(
  scheduler?: Pick<import('@kobato/server/infra/job-scheduler').JobScheduler, 'reschedule'>,
): void {
  ;(scheduler ?? getActiveRuntime()?.jobs)?.reschedule('webmentions.reverify')
}
