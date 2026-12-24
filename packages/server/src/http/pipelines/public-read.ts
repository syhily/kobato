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

export type PublicReadServed<E extends string | null, T> =
  | ContentNotModifiedSignal
  | { readonly kind: 'served'; readonly etag: E; readonly value: T }

export type PublicReadVerdict<E extends string | null, T> = ContentRedirectSignal | PublicReadServed<E, T>

function trackServedPageView(context: HandlerContext, target: EntityTarget | null): void {
  trackPageView(context.requestFacts, target, {
    isAdmin: context.viewer?.role === 'admin',
    clientAddress: context.clientAddress,
  })
}

function settlePublicRead<E extends string | null, T>(
  context: HandlerContext,
  ifNoneMatch: string | undefined,
  read: PublicRead<E, T>,
): PublicReadServed<E, T> {
  if (read.etag !== null && etagHeaderMatches(ifNoneMatch, read.etag)) {
    return { kind: 'not-modified', etag: read.etag }
  }

  trackServedPageView(context, read.target)
  return { kind: 'served', etag: read.etag, value: read.value }
}

export async function servePublicRead<E extends string | null, T>(
  context: HandlerContext,
  ifNoneMatch: string | undefined,
  load: () => Promise<T>,
  toRead: (loaded: T) => PublicRead<E, T>,
): Promise<PublicReadServed<E, T>> {
  return settlePublicRead(context, ifNoneMatch, toRead(await load()))
}

export async function servePublicDetailRead<E extends string | null, U, V = U>(
  context: HandlerContext,
  ifNoneMatch: string | undefined,
  load: () => Promise<ContentRedirectSignal | U>,
  toRead: (loaded: U) => PublicRead<E, V>,
): Promise<PublicReadVerdict<E, V>> {
  const loaded = await load()
  if (isContentRedirectSignal(loaded)) {
    return loaded
  }
  return settlePublicRead(context, ifNoneMatch, toRead(loaded))
}
