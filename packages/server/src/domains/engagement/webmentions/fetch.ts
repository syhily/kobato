import type { SafeFetchFailure } from '@kobato/server/infra/safe-fetch'

import { descriptorFor, DomainError } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'
import { safeFetch } from '@kobato/server/infra/safe-fetch'

const log = getLogger('webmentions.fetch')

const MAX_SOURCE_BYTES = 1024 * 1024

const WEBMENTION_UA = 'Kobato Webmention Receiver (+https://yufan.me/webmention)'

function sourceFetchError(result: SafeFetchFailure): DomainError {
  switch (result.reason) {
    case 'invalid-url':
    case 'bad-protocol':
      return new DomainError('BAD_REQUEST', descriptorFor('webmentions.error.fetchInvalidUrl'))
    case 'bad-port':
      return new DomainError('BAD_REQUEST', descriptorFor('webmentions.error.fetchBadPort'))
    case 'blocked-host':
      return new DomainError('BAD_REQUEST', descriptorFor('webmentions.error.fetchBlockedHost'))
    case 'too-many-redirects':
      return new DomainError('BAD_REQUEST', descriptorFor('webmentions.error.fetchTooManyRedirects'))
    case 'missing-redirect-location':
    case 'redirect-vetoed':
      return new DomainError('BAD_REQUEST', descriptorFor('webmentions.error.fetchInvalidRedirect'))
    case 'dns-failure':
      log.warn('Webmention source DNS resolution failed', { url: result.url, error: result.error })
      return new DomainError('BAD_REQUEST', descriptorFor('webmentions.error.fetchDnsFailure'), undefined, {
        retryable: true,
      })
    case 'timeout':
    case 'fetch-failed':
      log.warn('Webmention source fetch failed', { url: result.url, error: result.error })
      return new DomainError('BAD_REQUEST', descriptorFor('webmentions.error.fetchUnreachable'), undefined, {
        retryable: true,
      })
    case 'http-error':
      return new DomainError(
        'BAD_REQUEST',
        descriptorFor('webmentions.error.fetchHttpStatus', { status: result.status }),
        undefined,
        { retryable: result.status !== null && result.status >= 500 },
      )
    case 'too-large':
      return new DomainError('BAD_REQUEST', descriptorFor('webmentions.error.fetchTooLarge'))
  }
}

const HTML_MEDIA_TYPES = new Set(['text/html', 'application/xhtml+xml'])

export function isHtmlContentType(header: string | null | undefined): boolean {
  if (header === null || header === undefined) {
    return true
  }
  const mediaType = header.split(';', 1)[0]?.trim().toLowerCase() ?? ''
  return mediaType === '' || HTML_MEDIA_TYPES.has(mediaType)
}

export async function fetchSourceHtml(sourceUrl: string): Promise<string> {
  const result = await safeFetch(sourceUrl, {
    maxBytes: MAX_SOURCE_BYTES,
    headers: { 'User-Agent': WEBMENTION_UA, Accept: 'text/html, application/xhtml+xml' },
    operation: 'webmentions.source',
  })
  if (!result.ok) {
    throw sourceFetchError(result)
  }
  if (!isHtmlContentType(result.response.headers.get('content-type'))) {
    throw new DomainError('BAD_REQUEST', descriptorFor('webmentions.error.fetchNotHtml'))
  }
  return new TextDecoder('utf-8').decode(result.body)
}
