import type { ContentNotModifiedSignal, ContentRedirectSignal } from '@kobato/api/contracts/public/content'
import type { EntityTarget } from '@kobato/db/sqlite/target'
import type { HandlerContext } from '@kobato/server/http/request-context'

import { isContentRedirectSignal } from '@kobato/api/contracts/public/content'
import { etagHeaderMatches } from '@kobato/api/floor/utils/etag'
import { trackPageView } from '@kobato/server/domains/analytics/track'

export interface PublicRead<E extends string | null, T> {
  readonly etag: E
  readonly target: EntityTarget | null
  readonly payload: T
}

export type PublicReadResponse<R> = ContentNotModifiedSignal | R

export function servePublicRead<E extends string | null, T, R>(
  context: HandlerContext,
  ifNoneMatch: string | undefined,
  load: () => Promise<PublicRead<E, T>>,
  toOk: (value: T, etag: E) => R,
): Promise<PublicReadResponse<R>>
export function servePublicRead<E extends string | null, T, R>(
  context: HandlerContext,
  ifNoneMatch: string | undefined,
  load: () => Promise<ContentRedirectSignal | PublicRead<E, T>>,
  toOk: (value: T, etag: E) => R,
): Promise<ContentRedirectSignal | PublicReadResponse<R>>
export async function servePublicRead<E extends string | null, T, R>(
  context: HandlerContext,
  ifNoneMatch: string | undefined,
  load: () => Promise<ContentRedirectSignal | PublicRead<E, T>>,
  toOk: (value: T, etag: E) => R,
): Promise<ContentRedirectSignal | PublicReadResponse<R>> {
  const loaded = await load()
  if (isContentRedirectSignal(loaded)) {
    return loaded
  }
  if (loaded.etag !== null && etagHeaderMatches(ifNoneMatch, loaded.etag)) {
    return { kind: 'not-modified', etag: loaded.etag }
  }

  trackPageView(context.requestFacts, loaded.target, {
    isAdmin: context.viewer?.role === 'admin',
    clientAddress: context.clientAddress,
  })
  return toOk(loaded.payload, loaded.etag)
}
