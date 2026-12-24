import {
  adminCacheStatsDto,
  adminCacheClearInput,
  adminCacheGetStatsInput,
  clearCacheResultDto,
} from '@kobato/api/contracts/admin/cache'
import { auditMeta } from '@kobato/api/rpc/audit-meta'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminCacheContract = {
  getStats: defineQuery({ access: 'admin' }).input(adminCacheGetStatsInput).output(adminCacheStatsDto),
  clear: defineMutation({ access: 'admin' })
    .input(adminCacheClearInput)
    .output(clearCacheResultDto)
    .meta(
      auditMeta(adminCacheClearInput, clearCacheResultDto, {
        resourceType: 'cache',
        action: 'cache_cleared',
        details: (input) => ({ target: input.target }),
      }),
    ),
}
