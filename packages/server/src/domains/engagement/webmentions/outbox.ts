import type { Database } from '@kobato/db/sqlite/database'
import type { WebmentionOutboxRow } from '@kobato/db/sqlite/types'

import {
  markWebmentionOutboxRetry,
  markWebmentionOutboxSent,
  markWebmentionOutboxTerminal,
  pickDueWebmentionOutbox,
  setWebmentionOutboxEndpoint,
} from '@kobato/db/sqlite/operations/engagement/webmention-outbox'
import {
  discoverEndpoint,
  formatFetchFailure,
  type DiscoveryResult,
} from '@kobato/server/domains/engagement/webmentions/discover'
import {
  runDueRows,
  truncateFailureMessage,
  webmentionBackoffMs,
} from '@kobato/server/domains/engagement/webmentions/queue-run'
import { getLogger } from '@kobato/server/infra/logger'
import { safeFetch } from '@kobato/server/infra/safe-fetch'

const log = getLogger('webmentions.outbox')

export const OUTBOX_BATCH_SIZE = 5
export const OUTBOX_MAX_ATTEMPTS = 5

const MAX_RESPONSE_BYTES = 16 * 1024

function senderUa(website: string): string {
  return `Kobato Webmention Sender (+${website})`
}

export type SendResult = { kind: 'ok' } | { kind: 'rejected'; status: number } | { kind: 'retry'; error: string }

async function sendWebmention(
  endpoint: string,
  sourceUrl: string,
  targetUrl: string,
  website: string,
): Promise<SendResult> {
  const result = await safeFetch(endpoint, {
    method: 'POST',
    maxBytes: MAX_RESPONSE_BYTES,
    operation: 'webmentions.send',
    headers: {
      'User-Agent': senderUa(website),
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: '*/*',
    },
    body: new URLSearchParams({ source: sourceUrl, target: targetUrl }).toString(),
  })
  if (result.ok) {
    return { kind: 'ok' }
  }
  if (result.reason === 'http-error' && result.status !== null && result.status >= 400 && result.status < 500) {
    return { kind: 'rejected', status: result.status }
  }
  return { kind: 'retry', error: formatFetchFailure(result) }
}

export interface OutboxHooks {
  discover: (targetUrl: string) => Promise<DiscoveryResult>
  send: (endpoint: string, sourceUrl: string, targetUrl: string) => Promise<SendResult>
}

function defaultOutboxHooks(website: string): OutboxHooks {
  return {
    discover: (targetUrl) => discoverEndpoint(targetUrl, senderUa(website)),
    send: (endpoint, sourceUrl, targetUrl) => sendWebmention(endpoint, sourceUrl, targetUrl, website),
  }
}

async function scheduleRetry(db: Database, row: WebmentionOutboxRow, error: string): Promise<void> {
  const attempts = row.attempts + 1
  if (attempts >= OUTBOX_MAX_ATTEMPTS) {
    await markWebmentionOutboxTerminal(db, row.id, 'failed', truncateFailureMessage(error), attempts)
    log.warn('Webmention send exhausted attempts', { targetUrl: row.targetUrl, attempts, error })
    return
  }
  await markWebmentionOutboxRetry(db, row.id, attempts, new Date(Date.now() + webmentionBackoffMs(attempts)), error)
}

export async function processWebmentionOutboxRow(
  db: Database,
  row: WebmentionOutboxRow,
  website = '',
  hooks: OutboxHooks = defaultOutboxHooks(website),
): Promise<void> {
  let endpoint = row.endpoint
  if (endpoint === null) {
    const discovery = await hooks.discover(row.targetUrl)
    if (discovery.kind === 'retry') {
      await scheduleRetry(db, row, discovery.error)
      return
    }
    if (discovery.kind === 'none') {
      await markWebmentionOutboxTerminal(db, row.id, 'no-endpoint')
      return
    }
    endpoint = discovery.endpoint
    await setWebmentionOutboxEndpoint(db, row.id, endpoint)
  }

  const result = await hooks.send(endpoint, row.sourceUrl, row.targetUrl)
  if (result.kind === 'ok') {
    await markWebmentionOutboxSent(db, row.id)
    return
  }
  if (result.kind === 'rejected') {
    await markWebmentionOutboxTerminal(db, row.id, 'failed', `http-${result.status}`)
    return
  }
  await scheduleRetry(db, row, result.error)
}

export async function runWebmentionOutboxBatch(
  db: Database,
  website: string,
  hooks: OutboxHooks = defaultOutboxHooks(website),
): Promise<number> {
  return runDueRows({
    pick: () => pickDueWebmentionOutbox(db, new Date(), OUTBOX_BATCH_SIZE),
    handleRow: (row) => processWebmentionOutboxRow(db, row, website, hooks),
    log,
    rowThrewMessage: 'Webmention outbox row processing threw',
    onRowError: (row, error) =>
      scheduleRetry(db, row, error instanceof Error ? error.message : String(error)).catch(() => undefined),
  })
}
