import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { CACHE_DECLARATIONS, FIXED_CACHE_PREFIXES } from '@kobato/api/floor/settings/cache-registry'
import { fromKeyValues, isNonEmptyArray } from '@kobato/api/floor/utils/type-guards'

export const CACHE_PREFIX_PATTERN = /^[a-z0-9_-]+:$/i
export const MIN_CACHE_TTL_SECONDS = 60 * 60
export const MAX_CACHE_TTL_SECONDS = 60 * 60 * 24 * 30

export type CacheBucketId = (typeof CACHE_DECLARATIONS)[number]['id']

export const CACHE_BUCKET_IDS: readonly [CacheBucketId, ...CacheBucketId[]] = (() => {
  const ids = CACHE_DECLARATIONS.map((entry) => entry.id)
  if (!isNonEmptyArray(ids)) {
    throw new Error('CACHE_DECLARATIONS must declare at least one cache bucket')
  }
  return ids
})()

export type TunableCacheBucketId = (typeof CACHE_DECLARATIONS)[number] extends infer Entry
  ? Entry extends { readonly tunable: true; readonly id: infer Id }
    ? Id
    : never
  : never

const tunableIds: TunableCacheBucketId[] = []
for (const entry of CACHE_DECLARATIONS) {
  if (entry.tunable) {
    tunableIds.push(entry.id)
  }
}

export const TUNABLE_CACHE_BUCKET_IDS: readonly TunableCacheBucketId[] = tunableIds

const TUNABLE_ID_SET: ReadonlySet<string> = new Set(TUNABLE_CACHE_BUCKET_IDS)

export function isTunableCacheBucket(id: CacheBucketId): id is TunableCacheBucketId {
  return TUNABLE_ID_SET.has(id)
}

export interface CacheBucketSlot {
  prefix: string
  ttlSeconds: number
}

const TUNABLE_DECLARATIONS = CACHE_DECLARATIONS.filter(
  (entry): entry is Extract<(typeof CACHE_DECLARATIONS)[number], { readonly tunable: true }> => entry.tunable,
)

export const CACHE_BUCKET_FALLBACKS: Record<TunableCacheBucketId, CacheBucketSlot> = fromKeyValues(
  TUNABLE_DECLARATIONS.map(
    (entry) => [entry.id, { prefix: entry.defaultPrefix, ttlSeconds: entry.defaultTtlSeconds }] as const,
  ),
)

export type ReservedCacheBucketId = 'session' | 'rateLimit'

export interface ReservedCacheBucket {
  id: ReservedCacheBucketId
  prefix: string
  labelId: UiMessageId
  descriptionId: UiMessageId
}

export const RESERVED_CACHE_BUCKETS: readonly ReservedCacheBucket[] = [
  {
    id: 'session',
    prefix: 'session:',
    labelId: 'admin.cache.reserved.session.label',
    descriptionId: 'admin.cache.reserved.session.description',
  },
  {
    id: 'rateLimit',
    prefix: 'rate-limit:',
    labelId: 'admin.cache.reserved.rateLimit.label',
    descriptionId: 'admin.cache.reserved.rateLimit.description',
  },
]

export const RESERVED_CACHE_PREFIXES: readonly string[] = [
  ...RESERVED_CACHE_BUCKETS.map((bucket) => bucket.prefix),
  'avatar-status:',
]

export const PROTECTED_CACHE_PREFIXES: readonly string[] = [...RESERVED_CACHE_PREFIXES, ...FIXED_CACHE_PREFIXES]

export interface CacheBucket {
  id: CacheBucketId
  label: string
  description: string
  prefix: string
  ttlSeconds: number
  pattern: string
}

export type ClearCacheTarget = CacheBucketId | 'all'

export interface ClearCacheInput {
  target: ClearCacheTarget
}
