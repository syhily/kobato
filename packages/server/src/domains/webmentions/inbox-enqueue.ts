import type { Database } from '@kobato/db/sqlite/database'

import {
  countQueuedWebmentionInbox,
  countQueuedWebmentionInboxBySourceHost,
  upsertWebmentionInbox,
} from '@kobato/db/sqlite/operations/engagement/webmention-inbox'

import type { WebmentionReceiveInput } from './schema'

import { DomainError, descriptorFor } from '../../infra/http/errors'
import { rescheduleWebmentionInbox } from './scheduler'
import { resolveWebmentionTargetOrThrow } from './target'
import { requireSourceKey } from './verify'

export const INBOX_MAX_QUEUED = 5000
export const INBOX_MAX_QUEUED_PER_SOURCE_HOST = 50

export async function enqueueWebmention(db: Database, input: WebmentionReceiveInput): Promise<void> {
  const target = await resolveWebmentionTargetOrThrow(db, input.target)
  const sourceKey = requireSourceKey(input.source)
  const [queued, queuedFromHost] = [
    await countQueuedWebmentionInbox(db),
    await countQueuedWebmentionInboxBySourceHost(db, new URL(sourceKey).origin),
  ]
  if (queued >= INBOX_MAX_QUEUED || queuedFromHost >= INBOX_MAX_QUEUED_PER_SOURCE_HOST) {
    throw new DomainError('TOO_MANY_REQUESTS', descriptorFor('webmentions.error.queueFull'))
  }
  await upsertWebmentionInbox(db, { sourceUrl: sourceKey, targetUrl: target.canonicalUrl })
  rescheduleWebmentionInbox()
}
