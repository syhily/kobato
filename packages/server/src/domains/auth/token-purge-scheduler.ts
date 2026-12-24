import { jobDb, registerJob } from '../../infra/job-registry'
import { nextDailyMaintenanceDelayMs } from '../../infra/job-timing'
import { getLogger } from '../../infra/logger'
import { purgeExpired } from './verification-tokens'

const log = getLogger('auth.token-purge')

registerJob({
  name: 'auth.token-purge',
  task: { key: 'token-purge', recordHistory: true },
  nextDelayMs: nextDailyMaintenanceDelayMs,
  run: async () => {
    const deleted = await purgeExpired(jobDb())
    if (deleted > 0) {
      log.info('purged expired verification tokens', { deleted })
    }
  },
})
