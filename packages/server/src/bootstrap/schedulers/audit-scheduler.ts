import type { JobDefinition } from '@kobato/server/infra/job-scheduler'

import { runArchiveJob } from '@kobato/server/domains/audit/archive'
import { computeNextRun } from '@kobato/server/infra/job-timing'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('audit.scheduler')

export const auditArchiveJobDefinition: JobDefinition = {
  name: 'audit.scheduler',
  task: { key: 'audit-archive', recordHistory: true },
  nextDelayMs: ({ settings }) => {
    const bundle = settings.bundle()
    if (!bundle) {
      log.warn('Settings not hydrated; audit archive suspended')
      return null
    }
    const timeZone = bundle.siteIdentity?.timeZone ?? 'UTC'
    const delayMs =
      computeNextRun({ frequency: 'daily', hour: 4, minute: 0 }, timeZone, new Date()).getTime() - Date.now()
    log.info('Next audit archive scheduled', { delayMs })
    return delayMs
  },
  run: async ({ db, settings, runtime }) => {
    await runArchiveJob(db, settings.bundle(), runtime)
  },
}
