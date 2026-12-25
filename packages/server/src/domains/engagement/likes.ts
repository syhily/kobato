import type { Database } from '@kobato/db/sqlite/database'
import type { EntityTarget } from '@kobato/db/sqlite/target'
import type { JobDefinition } from '@kobato/server/infra/job-scheduler'

import { makeToken } from '@kobato/api/floor/auth/security'
import { purgeOldLikeTokens, recordLikeAndCount } from '@kobato/db/sqlite/operations/engagement/like'
import { startOfDay, subDays } from 'date-fns'

export async function increaseLikes(db: Database, target: EntityTarget): Promise<{ likes: number; token: string }> {
  const token = makeToken(64)
  const likes = await recordLikeAndCount(db, token, target)
  return { likes, token }
}

export async function purgeStaleLikeTokens(db: Database): Promise<void> {
  const thirtyDaysAgo = startOfDay(subDays(new Date(), 30))
  await purgeOldLikeTokens(db, thirtyDaysAgo)
}

const SWEEP_INTERVAL_MS = 60 * 60 * 1000

export const likeTokenSweepJob: JobDefinition = {
  name: 'engagement.like-token-sweep',
  nextDelayMs: () => SWEEP_INTERVAL_MS,
  run: async ({ db }) => {
    await purgeStaleLikeTokens(db)
  },
}
