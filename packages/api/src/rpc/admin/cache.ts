import {
  adminCacheStatsDto,
  adminCacheClearInput,
  adminCacheGetStatsInput,
  clearCacheResultDto,
} from '../../contracts/admin/cache'
import { defineProcedure } from '../define-procedure'

export const adminCacheContract = {
  getStats: defineProcedure({ method: 'GET', path: '/admin/cache/get-stats' })
    .input(adminCacheGetStatsInput)
    .output(adminCacheStatsDto),
  clear: defineProcedure({ method: 'POST', path: '/admin/cache/clear' })
    .input(adminCacheClearInput)
    .output(clearCacheResultDto),
}
