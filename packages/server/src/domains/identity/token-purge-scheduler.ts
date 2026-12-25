import type { JobDefinition } from '@kobato/server/infra/job-scheduler'

import { purgeExpired } from '@kobato/server/domains/identity/verification-tokens'
import { nextDailyMaintenanceDelayMs } from '@kobato/server/infra/job-timing'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('auth.token-purge')

export const tokenPurgeJob: JobDefinition = {
  name: 'auth.token-purge',
  task: { key: 'token-purge', recordHistory: true },
  nextDelayMs: ({ settings }) => nextDailyMaintenanceDelayMs(settings.bundle()?.siteIdentity?.timeZone ?? 'UTC'),
  run: async ({ db }) => {
    const deleted = await purgeExpired(db)
    if (deleted > 0) {
      log.info('purged expired verification tokens', { deleted })
    }
  },
}
