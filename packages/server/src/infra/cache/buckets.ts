import type { CacheBucketStats, ReservedCacheBucketStats } from '@kobato/api/contracts/admin/cache'
import type { CacheBucket, CacheBucketId, ReservedCacheBucketId } from '@kobato/api/floor/settings/cache-bucket'
import type { Database } from '@kobato/db/sqlite/database'

import { CACHE_BUCKET_IDS, RESERVED_CACHE_BUCKETS } from '@kobato/api/floor/settings/cache-bucket'
import { CACHE_DECLARATIONS } from '@kobato/api/floor/settings/cache-registry'
import { fromKeyValues } from '@kobato/api/floor/utils/type-guards'
import { countLiveSessions } from '@kobato/db/sqlite/operations/identity/session'
import { resolveAppLocalization } from '@kobato/server/floor/settings/app-localization'
import { clearBucketDir, clearBucketEntries, statBucket } from '@kobato/server/infra/cache/file-store'
import { clearMemoryBucket } from '@kobato/server/infra/cache/memory-store'
import { bumpCounter, isCounterBucket, resolveCacheSlot } from '@kobato/server/infra/cache/registry'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import { rateLimitEntryCount } from '@kobato/server/infra/rate-limit'
import { getBlogSettingsSnapshotSync } from '@kobato/server/infra/settings-holder'

export function getCacheBuckets(): CacheBucket[] {
  const t = createServerTranslator(resolveAppLocalization(getBlogSettingsSnapshotSync()).locale)
  return CACHE_DECLARATIONS.map((declaration) => {
    const slot = resolveCacheSlot(declaration.id)
    return {
      id: declaration.id,
      label: t.format(declaration.labelId),
      description: t.format(declaration.descriptionId, { prefix: slot.prefix }),
      prefix: slot.prefix,
      ttlSeconds: slot.ttlSeconds,
      pattern: `${slot.prefix}*`,
    }
  })
}

export function getBucket(id: CacheBucketId): CacheBucket | undefined {
  return getCacheBuckets().find((bucket) => bucket.id === id)
}

export async function clearBucket(bucket: CacheBucket): Promise<number> {
  clearMemoryBucket(bucket.id)
  if (isCounterBucket(bucket.id)) {
    const generation = bumpCounter(bucket.id)
    if (generation === null) {
      throw new Error(`cache bucket clear aborted: generation bump failed for '${bucket.id}'`)
    }
    return clearBucketEntries(bucket.id)
  }
  return clearBucketDir(bucket.id)
}

export async function snapshotAllBuckets(): Promise<CacheBucketStats[]> {
  return Promise.all(
    getCacheBuckets().map(async (bucket) => {
      const usage = await statBucket(bucket.id)
      return {
        id: bucket.id,
        label: bucket.label,
        description: bucket.description,
        prefix: bucket.prefix,
        ttlSeconds: bucket.ttlSeconds,
        pattern: bucket.pattern,
        keyCount: usage.keyCount,
        byteSize: usage.byteSize,
      }
    }),
  )
}

async function countReservedBucket(db: Database, id: ReservedCacheBucketId): Promise<number> {
  if (id === 'session') {
    return countLiveSessions(db)
  }
  return rateLimitEntryCount()
}

export async function snapshotReservedBuckets(db: Database): Promise<ReservedCacheBucketStats[]> {
  const t = createServerTranslator(resolveAppLocalization(getBlogSettingsSnapshotSync()).locale)
  return Promise.all(
    RESERVED_CACHE_BUCKETS.map(async (bucket) => ({
      id: bucket.id,
      label: t.format(bucket.labelId),
      description: t.format(bucket.descriptionId),
      keyCount: await countReservedBucket(db, bucket.id),
    })),
  )
}

export async function clearAllBuckets(): Promise<Record<CacheBucketId, number>> {
  const buckets = getCacheBuckets()
  const entries = await Promise.all(buckets.map(async (bucket) => [bucket.id, await clearBucket(bucket)] as const))
  const result: Record<CacheBucketId, number> = fromKeyValues(CACHE_BUCKET_IDS.map((id) => [id, 0] as const))
  for (const [id, removed] of entries) {
    result[id] = removed
  }
  return result
}
