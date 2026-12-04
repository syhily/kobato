import { isoDateTime } from '@kobato/api/contracts/primitives'
import { CACHE_BUCKET_IDS } from '@kobato/api/floor/settings/cache-bucket'
import z from 'zod'

const cacheBucketId = z.enum(CACHE_BUCKET_IDS)
const reservedCacheBucketId = z.enum(['session', 'rateLimit'])

const cacheBucketStatsDto = z.object({
  id: cacheBucketId,
  label: z.string().trim(),
  description: z.string().trim(),
  prefix: z.string().trim(),
  ttlSeconds: z.int().nonnegative(),
  pattern: z.string().trim(),
  keyCount: z.int().nonnegative(),
  byteSize: z.int().nonnegative(),
})
export type CacheBucketStats = z.output<typeof cacheBucketStatsDto>

const reservedCacheBucketStatsDto = z.object({
  id: reservedCacheBucketId,
  label: z.string().trim(),
  description: z.string().trim(),
  keyCount: z.int().nonnegative(),
})
export type ReservedCacheBucketStats = z.output<typeof reservedCacheBucketStatsDto>

export const adminCacheStatsDto = z.object({
  buckets: z.array(cacheBucketStatsDto),
  reserved: z.array(reservedCacheBucketStatsDto),
  total: z.int().nonnegative(),
  generatedAt: isoDateTime,
})
export type AdminCacheStatsDto = z.output<typeof adminCacheStatsDto>

export const clearCacheResultDto = z.object({
  cleared: z.array(
    z.object({
      bucketId: cacheBucketId,
      label: z.string().trim(),
      removed: z.int().nonnegative(),
    }),
  ),
  total: z.int().nonnegative(),
  refreshedStats: adminCacheStatsDto,
})
export type ClearCacheResultDto = z.output<typeof clearCacheResultDto>

export const adminCacheGetStatsInput = z.object({})
export type AdminCacheGetStatsInput = z.output<typeof adminCacheGetStatsInput>

export const adminCacheClearInput = z.object({ target: z.union([z.enum(CACHE_BUCKET_IDS), z.literal('all')]) })
export type AdminCacheClearInput = z.output<typeof adminCacheClearInput>
