import type { CacheBucketId } from '@kobato/api/floor/settings/cache-bucket'
import type { Database } from '@kobato/db/sqlite/database'
import type { JobDefinition } from '@kobato/server/infra/job-scheduler'

import { CACHE_DECLARATIONS } from '@kobato/api/floor/settings/cache-registry'
import { purgeExpiredOneTimeTokens } from '@kobato/db/sqlite/operations/identity/otp'
import { purgeExpiredSessions } from '@kobato/db/sqlite/operations/identity/session'
import { sweepBucket } from '@kobato/server/infra/cache/file-store'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('kv.maintenance')

const SWEEP_INTERVAL_MS = 60 * 60 * 1000

const SWEEP_BYTE_CAPS: Partial<Record<CacheBucketId, number>> = {
  imageVariant: 512 * 1024 * 1024,
}

export async function sweepExpiredKvEntries(db: Database): Promise<void> {
  const now = new Date()
  await purgeExpiredOneTimeTokens(db, now)
  await purgeExpiredSessions(db, now)
  await sweepFileCache()
}

async function sweepFileCache(now: number = Date.now()): Promise<void> {
  for (const declaration of CACHE_DECLARATIONS) {
    try {
      await sweepBucket(declaration.id, now, SWEEP_BYTE_CAPS[declaration.id])
    } catch (error) {
      log.warn('cache file sweep failed', { bucket: declaration.id, error })
    }
  }
}

export const kvMaintenanceJob: JobDefinition = {
  name: 'kv.maintenance',
  task: { key: 'kv-sweep', recordHistory: true },
  nextDelayMs: () => SWEEP_INTERVAL_MS,
  run: async ({ db }) => {
    await sweepExpiredKvEntries(db)
    log.info('Expired kv entries swept')
  },
}
