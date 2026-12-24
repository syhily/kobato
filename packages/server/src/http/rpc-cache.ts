import type { HandlerContext } from '@kobato/server/http/request-context'
import type { RepresentationFingerprint } from '@kobato/server/infra/http/etag'
import type { CacheStore } from '@orpc/experimental-cache'
import type z from 'zod'

import { formatLocalDate } from '@kobato/api/floor/settings/site-date'
import { rpcCacheStore, rpcCacheWaitUntil } from '@kobato/server/infra/cache/rpc-store'
import { listingRepresentation, representationFromLocalization } from '@kobato/server/infra/http/etag'
import { revalidate } from '@orpc/experimental-cache'
import { os } from '@orpc/server'

export const CONTENT_CACHE_TAG = 'content'

export interface RpcCacheContextExtra {
  'cache/store': CacheStore
  'cache/waitUntil': (promise: Promise<unknown>) => void
}

const base = os.$context<HandlerContext>()

const rpcCacheContext = base.middleware(({ next }) =>
  next({
    context: {
      'cache/store': rpcCacheStore(),
      'cache/waitUntil': rpcCacheWaitUntil,
    } satisfies RpcCacheContextExtra,
  }),
)

export const contentWrite = rpcCacheContext.use(revalidate({ tags: [CONTENT_CACHE_TAG] }))

export interface RpcReadCachePolicy {
  tags: readonly [string, ...string[]]
  ttlMs: number
  swrMs?: number
}

export const LISTING_READ_CACHE: RpcReadCachePolicy = {
  tags: [CONTENT_CACHE_TAG],
  ttlMs: 60_000,
  swrMs: 120_000,
}

export const DETAIL_READ_CACHE: RpcReadCachePolicy = {
  tags: [CONTENT_CACHE_TAG],
  ttlMs: 60_000,
}

function readFingerprint(context: HandlerContext, scope: 'listing' | 'detail'): RepresentationFingerprint {
  return scope === 'listing'
    ? listingRepresentation(context.localization)
    : representationFromLocalization(context.localization)
}

export async function rpcReadCache<T>(
  context: HandlerContext,
  scope: 'listing' | 'detail',
  keyParts: readonly (string | number | boolean | null)[],
  policy: RpcReadCachePolicy,
  load: () => Promise<T>,
  schema: z.ZodType<T>,
): Promise<T> {
  if (context.viewer !== null) {
    return load()
  }
  const fingerprint = readFingerprint(context, scope)
  const key = JSON.stringify([
    ...keyParts,
    fingerprint.version,
    fingerprint.locale,
    fingerprint.timeZone,
    fingerprint.timeFormat,
    fingerprint.revision,
    formatLocalDate(new Date(), 'yyyy-MM-dd', context.localization),
  ])
  const entry = await rpcCacheStore().getOrSet(key, load, {
    tags: policy.tags,
    ttl: policy.ttlMs,
    swr: policy.swrMs ?? 0,
    waitUntil: rpcCacheWaitUntil,
  })
  const parsed = schema.safeParse(entry.output)
  if (!parsed.success) {
    return load()
  }
  return parsed.data
}
