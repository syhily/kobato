import type { ContentNotModifiedSignal, ContentRedirectSignal } from '@kobato/api/contracts/public/content'
import type { EntityTarget } from '@kobato/db/sqlite/target'
import type { HandlerContext } from '@kobato/server/http/request-context'

import { isContentRedirectSignal } from '@kobato/api/contracts/public/content'
import { etagHeaderMatches } from '@kobato/api/floor/utils/etag'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { trackPageView } from '@kobato/server/domains/analytics/track'

export interface PublicRead<E extends string | null, T> {
  readonly etag: E
  readonly target: EntityTarget | null
  readonly value: T
}

export type PublicReadVerdict<E extends string | null, T, Loaded> =
  | Extract<Loaded, ContentRedirectSignal>
  | ContentNotModifiedSignal
  | { readonly kind: 'served'; readonly etag: E; readonly value: T }

function isServedRead<Loaded>(value: Loaded): value is Exclude<Loaded, ContentRedirectSignal> {
  return !isContentRedirectSignal(value)
}

function trackServedPageView(context: HandlerContext, target: EntityTarget | null): void {
  trackPageView(context.requestFacts, target, {
    isAdmin: context.viewer?.role === 'admin',
    clientAddress: context.clientAddress,
  })
}

export async function servePublicRead<E extends string | null, T, Loaded>(
  context: HandlerContext,
  ifNoneMatch: string | undefined,
  load: () => Promise<Loaded>,
  toRead: (loaded: Exclude<Loaded, ContentRedirectSignal>) => PublicRead<E, T>,
): Promise<PublicReadVerdict<E, T, Loaded>> {
  const loaded = await load()
  if (!isServedRead(loaded)) {
    return unsafeCast<Extract<Loaded, ContentRedirectSignal>>(loaded)
  }

  const read = toRead(loaded)
  if (read.etag !== null && etagHeaderMatches(ifNoneMatch, read.etag)) {
    return { kind: 'not-modified', etag: read.etag }
  }

  trackServedPageView(context, read.target)
  return { kind: 'served', etag: read.etag, value: read.value }
}
