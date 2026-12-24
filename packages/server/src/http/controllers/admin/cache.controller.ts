import { adminCacheContract } from '@kobato/api/rpc/admin/cache'
import { implementForAccess } from '@kobato/server/http/orpc-base'
import { clearAdminCache, getAdminCacheStats } from '@kobato/server/infra/cache/admin-ops'

const impl = implementForAccess(adminCacheContract, 'admin')

const getStats = impl.getStats.handler(({ context }) => getAdminCacheStats(context.db))

const clear = impl.clear.handler(async ({ input, context }) => {
  const result = await clearAdminCache(context.db, input.target)
  return result
})

export const adminCacheRouter = impl.router({ getStats, clear })
