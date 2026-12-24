import {
  adminCacheStatsDto,
  adminCacheClearInput,
  adminCacheGetStatsInput,
  clearCacheResultDto,
} from '../../contracts/admin/cache'
import { defineMutation, defineQuery } from '../define-procedure'

export const adminCacheContract = {
  getStats: defineQuery().input(adminCacheGetStatsInput).output(adminCacheStatsDto),
  clear: defineMutation().input(adminCacheClearInput).output(clearCacheResultDto),
}
