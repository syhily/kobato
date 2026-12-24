import { getBlogSettingsBundleSync } from '../../../floor/settings/snapshot'
import { jobDb, registerJob } from '../../../infra/job-registry'
import { computeNextRun } from '../../../infra/job-timing'
import { getLogger } from '../../../infra/logger'
import { runArchiveJob } from './archive'

const log = getLogger('audit.scheduler')

const auditArchiveJob = registerJob({
  name: 'audit.scheduler',
  task: { key: 'audit-archive', recordHistory: true },
  nextDelayMs: () => {
    const bundle = getBlogSettingsBundleSync()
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
  run: async () => {
    await runArchiveJob(jobDb())
  },
})

export async function rescheduleArchive(): Promise<void> {
  log.info('Rescheduling audit archive due to settings change')
  auditArchiveJob.reschedule()
}
