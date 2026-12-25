import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { WebmentionType } from '@kobato/api/contracts/public/webmentions'
import type { Database } from '@kobato/db/sqlite/database'
import type { WebmentionRow } from '@kobato/db/sqlite/types'
import type { SourceMetadata } from '@kobato/server/domains/engagement/webmentions/verify'

import { idFromString } from '@kobato/api/floor/utils/id'
import { findWebmentionById } from '@kobato/db/sqlite/operations/engagement/webmention'
import {
  applyWebmentionReverifyFailure,
  applyWebmentionReverifySuccess,
  hideExhaustedPendingWebmentions,
  pickWebmentionsDueForReverify,
  WEBMENTION_HIDE_STREAK,
} from '@kobato/db/sqlite/operations/engagement/webmention-verification'
import { runDueRows } from '@kobato/server/domains/engagement/webmentions/queue-run'
import { verifyWebmentionSource } from '@kobato/server/domains/engagement/webmentions/receive'
import { resolveWebmentionTarget } from '@kobato/server/domains/engagement/webmentions/target'
import { descriptorFor, DomainError, englishTextFor } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('webmentions.reverify')

export const REVERIFY_BATCH_SIZE = 10

type VerifySuccess = { ok: true; meta: SourceMetadata; type: WebmentionType }
type VerifyFailure = { ok: false; error: string; descriptor?: ErrorMessageDescriptor }
type VerifyOutcome = VerifySuccess | VerifyFailure

async function checkRow(
  db: Database,
  row: WebmentionRow,
  website: string,
  verify: typeof verifyWebmentionSource = verifyWebmentionSource,
): Promise<VerifyOutcome> {
  const target = await resolveWebmentionTarget(db, row.targetUrl, website)
  if (target === null) {
    const descriptor = descriptorFor('webmentions.error.targetNotFound')
    return { ok: false, error: englishTextFor(descriptor), descriptor }
  }
  try {
    const { meta, type } = await verify(row.sourceUrl, target.canonicalUrl)
    return { ok: true, meta, type }
  } catch (error) {
    if (!(error instanceof DomainError)) {
      log.warn('Webmention verification threw an unexpected error', { id: row.id, error })
    }
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      ...(error instanceof DomainError ? { descriptor: error.descriptor } : {}),
    }
  }
}

async function applyDailyOutcome(db: Database, row: WebmentionRow, outcome: VerifyOutcome): Promise<void> {
  if (outcome.ok) {
    await applyWebmentionReverifySuccess(db, row.id, { ...outcome.meta, type: outcome.type })
    return
  }
  const updated = await applyWebmentionReverifyFailure(db, row.id, {
    lastError: outcome.error,
    count: 'daily',
    hideStreak: WEBMENTION_HIDE_STREAK,
  })
  if (updated?.status === 'hidden') {
    log.info('Webmention hidden after consecutive verification failures', {
      id: row.id,
      streak: updated.verifyFailStreak,
    })
  }
}

export async function runWebmentionReverifyBatch(db: Database, website: string): Promise<number> {
  const swept = await hideExhaustedPendingWebmentions(db)
  if (swept > 0) {
    log.info('Exhausted pending webmentions hidden', { count: swept })
  }
  return runDueRows({
    pick: () => pickWebmentionsDueForReverify(db, new Date(), REVERIFY_BATCH_SIZE),
    handleRow: async (row) => applyDailyOutcome(db, row, await checkRow(db, row, website)),
    log,
    rowThrewMessage: 'Webmention reverify row processing threw',
  })
}

export async function reverifyWebmention(
  db: Database,
  id: string,
  website: string,
  verify?: typeof verifyWebmentionSource,
): Promise<WebmentionRow> {
  const row = await findWebmentionById(db, idFromString(id))
  if (row === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('webmentions.error.notFound'))
  }
  if (row.status === 'rejected') {
    throw new DomainError('BAD_REQUEST', descriptorFor('webmentions.error.rejected'))
  }
  const outcome = await checkRow(db, row, website, verify)
  if (!outcome.ok) {
    await applyWebmentionReverifyFailure(db, row.id, {
      lastError: outcome.error,
      count: 'manual',
      hideStreak: WEBMENTION_HIDE_STREAK,
    })
    throw new DomainError('BAD_REQUEST', outcome.descriptor ?? descriptorFor('webmentions.error.verifyFailed'))
  }
  const updated = await applyWebmentionReverifySuccess(db, row.id, {
    ...outcome.meta,
    type: outcome.type,
  })
  if (updated === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('webmentions.error.notFound'))
  }
  return updated
}
