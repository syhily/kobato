import type { ContentNotModifiedSignal, ContentRedirectSignal } from '@kobato/api/contracts/public/content'
import type { EntityTarget } from '@kobato/db/sqlite/target'
import type { HandlerContext } from '@kobato/server/http/request-context'

import { isContentRedirectSignal } from '@kobato/api/contracts/public/content'
import { etagHeaderMatches } from '@kobato/api/floor/utils/etag'
import { trackPageView } from '@kobato/server/domains/analytics/track'

export interface PublicRead<E extends string | null, T> {
  readonly etag: E
  readonly target: EntityTarget | null
  readonly value: T
}

export type PublicReadResponse<R> = ContentNotModifiedSignal | R

function trackServedPageView(context: HandlerContext, target: EntityTarget | null): void {
  trackPageView(context.requestFacts, target, {
    isAdmin: context.viewer?.role === 'admin',
    clientAddress: context.clientAddress,
  })
}

function settlePublicRead<E extends string | null, V, R>(
  context: HandlerContext,
  ifNoneMatch: string | undefined,
  read: PublicRead<E, V>,
  toOk: (value: V, etag: E) => R,
): PublicReadResponse<R> {
  if (read.etag !== null && etagHeaderMatches(ifNoneMatch, read.etag)) {
    return { kind: 'not-modified', etag: read.etag }
  }

  trackServedPageView(context, read.target)
  return toOk(read.value, read.etag)
}

export async function servePublicRead<E extends string | null, T, R>(
  context: HandlerContext,
  ifNoneMatch: string | undefined,
  load: () => Promise<T>,
  toRead: (loaded: T) => PublicRead<E, T>,
  toOk: (value: T, etag: E) => R,
): Promise<PublicReadResponse<R>> {
  return settlePublicRead(context, ifNoneMatch, toRead(await load()), toOk)
}

export async function servePublicDetailRead<E extends string | null, U, V, R>(
  context: HandlerContext,
  ifNoneMatch: string | undefined,
  load: () => Promise<ContentRedirectSignal | U>,
  toRead: (loaded: U) => PublicRead<E, V>,
  toOk: (value: V, etag: E) => R,
): Promise<ContentRedirectSignal | PublicReadResponse<R>> {
  const loaded = await load()
  if (isContentRedirectSignal(loaded)) {
    return loaded
  }
  return settlePublicRead(context, ifNoneMatch, toRead(loaded), toOk)
}
