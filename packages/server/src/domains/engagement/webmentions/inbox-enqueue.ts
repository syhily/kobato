import type { Database } from '@kobato/db/sqlite/database'
import type { WebmentionReceiveInput } from '@kobato/server/domains/engagement/webmentions/schema'
import type { JobScheduler } from '@kobato/server/infra/job-scheduler'

import {
  countQueuedWebmentionInbox,
  countQueuedWebmentionInboxBySourceHost,
  upsertWebmentionInbox,
} from '@kobato/db/sqlite/operations/engagement/webmention-inbox'
import { resolveWebmentionTargetOrThrow } from '@kobato/server/domains/engagement/webmentions/target'
import { requireSourceKey } from '@kobato/server/domains/engagement/webmentions/verify'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

const INBOX_MAX_QUEUED = 5000
export const INBOX_MAX_QUEUED_PER_SOURCE_HOST = 50

export async function enqueueWebmention(
  db: Database,
  input: WebmentionReceiveInput,
  website: string,
  scheduler?: Pick<JobScheduler, 'reschedule'>,
): Promise<void> {
  const target = await resolveWebmentionTargetOrThrow(db, input.target, website)
  const sourceKey = requireSourceKey(input.source)
  const [queued, queuedFromHost] = [
    await countQueuedWebmentionInbox(db),
    await countQueuedWebmentionInboxBySourceHost(db, new URL(sourceKey).origin),
  ]
  if (queued >= INBOX_MAX_QUEUED || queuedFromHost >= INBOX_MAX_QUEUED_PER_SOURCE_HOST) {
    throw new DomainError('TOO_MANY_REQUESTS', descriptorFor('webmentions.error.queueFull'))
  }
  await upsertWebmentionInbox(db, { sourceUrl: sourceKey, targetUrl: target.canonicalUrl })
  scheduler?.reschedule('webmentions.inbox')
}
