import type { WebmentionType } from '@kobato/api/contracts/public/webmentions'
import type { Database } from '@kobato/db/sqlite/database'
import type { WebmentionUpsertOutcome } from '@kobato/db/sqlite/operations/engagement/webmention'
import type { WebmentionRow } from '@kobato/db/sqlite/types'

import { upsertWebmention } from '@kobato/db/sqlite/operations/engagement/webmention'

import type { WebmentionReceiveInput } from './schema'

import { fireAndForgetNotify } from '../../infra/email/admin-notification'
import { descriptorFor, DomainError } from '../../infra/http/errors'
import { getLogger } from '../../infra/logger'
import { classifyWebmentionType } from './classify'
import { sendNewWebmention } from './email'
import { fetchSourceHtml } from './fetch'
import { resolveWebmentionTargetOrThrow } from './target'
import { extractSourceMetadata, requireSourceKey, sourceLinksToTarget, type SourceMetadata } from './verify'

const log = getLogger('webmentions.receive')

export interface ReceiveWebmentionResult {
  row: WebmentionRow
  outcome: WebmentionUpsertOutcome
}

export interface VerifiedSource {
  meta: SourceMetadata
  type: WebmentionType
}

export async function verifyWebmentionSource(sourceUrl: string, targetCanonicalUrl: string): Promise<VerifiedSource> {
  const html = await fetchSourceHtml(sourceUrl)
  if (!sourceLinksToTarget(html, sourceUrl, targetCanonicalUrl)) {
    throw new DomainError('BAD_REQUEST', descriptorFor('webmentions.error.sourceNotLinking'))
  }
  return { meta: extractSourceMetadata(html), type: classifyWebmentionType(html, sourceUrl, targetCanonicalUrl) }
}

export async function receiveWebmention(db: Database, input: WebmentionReceiveInput): Promise<ReceiveWebmentionResult> {
  const target = await resolveWebmentionTargetOrThrow(db, input.target)

  const { meta, type } = await verifyWebmentionSource(input.source, target.canonicalUrl)
  const sourceKey = requireSourceKey(input.source)
  const { row, outcome } = await upsertWebmention(db, {
    sourceUrl: sourceKey,
    targetUrl: target.canonicalUrl,
    status: 'pending',
    type,
    targetType: target.type,
    targetOwnerId: target.ownerId,
    verificationStatus: 'verified',
    lastVerifiedAt: new Date(),
    lastError: null,
    verifyFailStreak: 0,
    authorName: meta.authorName,
    title: meta.title,
    summary: meta.summary,
  })

  if (outcome !== 'updated') {
    fireAndForgetNotify(sendNewWebmention(row, target, { updated: outcome === 'demoted' }), log, 'new webmention')
  }
  return { row, outcome }
}
