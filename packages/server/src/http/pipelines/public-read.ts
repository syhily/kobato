import type { ContentNotModifiedSignal, ContentRedirectSignal } from '@kobato/api/floor/catalog/content-signals'
import type { EntityTarget } from '@kobato/db/sqlite/target'
import type { HandlerContext } from '@kobato/server/http/request-context'

import { isContentRedirectSignal } from '@kobato/api/floor/catalog/content-signals'
import { etagHeaderMatches } from '@kobato/api/floor/utils/etag'
import { trackPageView } from '@kobato/server/domains/analytics/track'

export interface PublicReadPayload<T> {
  readonly etag: string | null
  readonly target: EntityTarget | null
  readonly payload: T
}

export function servePublicRead<T>(
  context: HandlerContext,
  ifNoneMatch: string | undefined,
  load: () => Promise<PublicReadPayload<T>>,
): Promise<ContentNotModifiedSignal | T>
export function servePublicRead<T>(
  context: HandlerContext,
  ifNoneMatch: string | undefined,
  load: () => Promise<ContentRedirectSignal | PublicReadPayload<T>>,
): Promise<ContentRedirectSignal | ContentNotModifiedSignal | T>
export async function servePublicRead<T>(
  context: HandlerContext,
  ifNoneMatch: string | undefined,
  load: () => Promise<ContentRedirectSignal | PublicReadPayload<T>>,
): Promise<ContentRedirectSignal | ContentNotModifiedSignal | T> {
  const loaded = await load()
  if (isContentRedirectSignal(loaded)) {
    return loaded
  }
  if (loaded.etag !== null) {
    context.responseHeaders.set('ETag', loaded.etag)
    const inboundIfNoneMatch = context.request.headers.get('if-none-match') ?? ifNoneMatch ?? undefined
    if (etagHeaderMatches(inboundIfNoneMatch, loaded.etag)) {
      return { kind: 'not-modified', etag: loaded.etag }
    }
  }

  trackPageView(context.requestFacts, loaded.target, {
    settings: context.settings,
    isAdmin: context.viewer?.role === 'admin',
    clientAddress: context.clientAddress,
  })
  return loaded.payload
}
