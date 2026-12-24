import type { Database } from '@kobato/db/sqlite/database'
import type { EntityTarget } from '@kobato/db/sqlite/target'

import { makeToken } from '@kobato/api/floor/auth/security'
import { purgeOldLikeTokens, recordLikeAndCount } from '@kobato/db/sqlite/operations/engagement/like'
import { onDevHostDispose } from '@kobato/server/infra/dev-host-state'
import { getLogger } from '@kobato/server/infra/logger'
import { startOfDay, subDays } from 'date-fns'

const log = getLogger('content.likes')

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

let sweepTimer: NodeJS.Timeout | undefined
let sweepDb: Database | undefined

export function startLikeTokenSweep(db: Database): void {
  if (sweepTimer !== undefined) {
    return
  }
  sweepDb = db
  sweepTimer = setInterval(() => {
    if (sweepDb) {
      void purgeStaleLikeTokens(sweepDb).catch((err) => {
        log.warn('background sweep failed', { error: err })
      })
    }
  }, SWEEP_INTERVAL_MS)
  sweepTimer.unref?.()
}

export function resetLikeTokenSweep(): void {
  if (sweepTimer !== undefined) {
    clearInterval(sweepTimer)
    sweepTimer = undefined
  }
}

onDevHostDispose('domains/content/likes', resetLikeTokenSweep)
