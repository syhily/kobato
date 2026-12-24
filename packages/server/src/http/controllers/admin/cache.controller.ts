import { adminCacheContract } from '@kobato/api/rpc/admin/cache'

import { recordAuditEventFromContext } from '../../../domains/audit/services/record'
import { clearAdminCache, getAdminCacheStats } from '../../../infra/cache/admin-ops'
import { implementAdmin } from '../../orpc-base'

const impl = implementAdmin(adminCacheContract)

const getStats = impl.getStats.handler(({ context }) => getAdminCacheStats(context.db))

const clear = impl.clear.handler(async ({ input, context }) => {
  const result = await clearAdminCache(context.db, input.target)
  recordAuditEventFromContext(context, {
    action: 'cache_cleared',
    resourceType: 'cache',
    details: { target: input.target },
  })
  return result
})

export const adminCacheRouter = impl.router({ getStats, clear })
