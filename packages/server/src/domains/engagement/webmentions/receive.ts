import type { WebmentionType } from '@kobato/api/contracts/public/webmentions'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { WebmentionUpsertOutcome } from '@kobato/db/sqlite/operations/engagement/webmention'
import type { WebmentionRow } from '@kobato/db/sqlite/types'
import type { WebmentionReceiveInput } from '@kobato/server/domains/engagement/webmentions/schema'

import { upsertWebmention } from '@kobato/db/sqlite/operations/engagement/webmention'
import { classifyWebmentionType } from '@kobato/server/domains/engagement/webmentions/classify'
import { sendNewWebmention } from '@kobato/server/domains/engagement/webmentions/email'
import { fetchSourceHtml } from '@kobato/server/domains/engagement/webmentions/fetch'
import { resolveWebmentionTargetOrThrow } from '@kobato/server/domains/engagement/webmentions/target'
import {
  extractSourceMetadata,
  requireSourceKey,
  sourceLinksToTarget,
  type SourceMetadata,
} from '@kobato/server/domains/engagement/webmentions/verify'
import { fireAndForgetNotify } from '@kobato/server/infra/email/admin-notification'
import { emailEnvFromSettings } from '@kobato/server/infra/email/env'
import { descriptorFor, DomainError } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('webmentions.receive')

interface ReceiveWebmentionResult {
  row: WebmentionRow
  outcome: WebmentionUpsertOutcome
}

interface VerifiedSource {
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

export async function receiveWebmention(
  db: Database,
  input: WebmentionReceiveInput,
  website: string,
  settings: BlogSettingsBundle | null,
  effects: { sendNewWebmention?: typeof sendNewWebmention } = {},
): Promise<ReceiveWebmentionResult> {
  const env = emailEnvFromSettings(settings)
  const target = await resolveWebmentionTargetOrThrow(db, input.target, website)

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
    if (env !== null) {
      fireAndForgetNotify(
        (effects.sendNewWebmention ?? sendNewWebmention)(row, target, env, { updated: outcome === 'demoted' }),
        log,
        'new webmention',
      )
    }
  }
  return { row, outcome }
}
