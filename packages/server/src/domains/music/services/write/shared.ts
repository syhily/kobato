import type { Database } from '@kobato/db/sqlite/database'
import type { SafeFetchFailure } from '@kobato/server/infra/safe-fetch'

import { redactUrlForLog } from '@kobato/api/floor/utils/safe-url'
import { findMusicByPlayerId } from '@kobato/db/sqlite/operations/content/music'
import { descriptorFor } from '@kobato/server/infra/http/error-descriptor'
import { DomainError } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'
import { safeFetch } from '@kobato/server/infra/safe-fetch'
import { randomBytes } from 'node:crypto'

const log = getLogger('music.service')

const PLAYER_ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'
function generatePlayerId(): string {
  const bytes = randomBytes(16)
  let id = ''
  for (let i = 0; i < 16; i++) {
    id += PLAYER_ID_ALPHABET[bytes[i] % PLAYER_ID_ALPHABET.length]
  }
  return id
}
export const PLAYER_ID_RETRY_LIMIT = 5

export const MAX_AUDIO_BYTES = 25 * 1024 * 1024
export const MAX_COVER_BYTES = 5 * 1024 * 1024
export const COVER_SIZE = 300
export const COVER_JPEG_QUALITY = 85

const MUSIC_DOWNLOAD_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36'

export async function generateUniquePlayerId(db: Database): Promise<string> {
  for (let attempt = 0; attempt < PLAYER_ID_RETRY_LIMIT; attempt += 1) {
    const candidate = generatePlayerId()
    const collision = await findMusicByPlayerId(db, candidate)
    if (collision === null) {
      return candidate
    }
    log.warn('playerId collision; retrying', { candidate, attempt })
  }
  throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('music.error.playerIdConflict'))
}

function downloadError(result: SafeFetchFailure, originalUrl: string, what: 'audio' | 'cover'): DomainError {
  switch (result.reason) {
    case 'invalid-url':
      return new DomainError('BAD_REQUEST', descriptorFor('music.error.assetInvalidUrl', { asset: what }))
    case 'bad-protocol':
      return new DomainError('BAD_REQUEST', descriptorFor('music.error.assetBadProtocol', { asset: what }))
    case 'bad-port':
      return new DomainError('BAD_REQUEST', descriptorFor('music.error.assetBadPort', { asset: what }))
    case 'blocked-host':
      return new DomainError('BAD_REQUEST', descriptorFor('music.error.assetBlockedHost', { asset: what }))
    case 'too-many-redirects':
      return new DomainError('BAD_REQUEST', descriptorFor('music.error.assetTooManyRedirects', { asset: what }))
    case 'too-large':
      return new DomainError('BAD_REQUEST', descriptorFor('music.error.assetTooLarge', { asset: what }))
    case 'http-error':
      log.error('Music asset fetch returned non-2xx', {
        url: redactUrlForLog(originalUrl),
        what,
        status: result.status,
      })
      return new DomainError(
        'INTERNAL_SERVER_ERROR',
        descriptorFor('music.error.downloadFailedStatus', { asset: what, status: result.status }),
      )
    case 'dns-failure':
      log.error('Music asset DNS resolution failed', { url: redactUrlForLog(result.url), what, error: result.error })
      return new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('music.error.downloadFailed', { asset: what }))
    case 'timeout':
    case 'fetch-failed':
      log.error('Music asset fetch failed', { url: redactUrlForLog(result.url), what, error: result.error })
      return new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('music.error.downloadFailed', { asset: what }))
    case 'missing-redirect-location':
    case 'redirect-vetoed':
      return new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('music.error.downloadFailed', { asset: what }))
  }
}

export async function downloadBinary(url: string, maxBytes: number, what: 'audio' | 'cover'): Promise<Buffer> {
  const result = await safeFetch(url, {
    timeoutMs: 30_000,
    maxBytes,
    maxRedirects: 5,
    headers: { 'User-Agent': MUSIC_DOWNLOAD_UA },
    operation: 'music.asset',
  })
  if (!result.ok) {
    throw downloadError(result, url, what)
  }
  return Buffer.from(result.body)
}
