import {
  adminCacheStatsDto,
  adminCacheClearInput,
  adminCacheGetStatsInput,
  clearCacheResultDto,
} from '@kobato/api/contracts/admin/cache'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminCacheContract = {
  getStats: defineQuery().input(adminCacheGetStatsInput).output(adminCacheStatsDto),
  clear: defineMutation().input(adminCacheClearInput).output(clearCacheResultDto),
}
