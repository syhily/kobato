import type { JobDefinition } from '@kobato/server/infra/job-scheduler'

import { runScheduledGeoipUpdate } from '@kobato/server/domains/analytics/geoip/update'
import { computeNextRun } from '@kobato/server/infra/job-timing'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('analytics.geoip-scheduler')

export const geoipUpdateJobDefinition: JobDefinition = {
  name: 'analytics.geoip-scheduler',
  task: { key: 'geoip-update', recordHistory: true },
  nextDelayMs: ({ settings }) => {
    const bundle = settings.bundle()
    if (!bundle) {
      log.warn('Settings not hydrated; GeoIP auto-update suspended')
      return null
    }
    if (!bundle.analytics?.analytics.geoipAutoUpdate) {
      return null
    }
    const timeZone = bundle.siteIdentity?.timeZone ?? 'UTC'
    const delayMs =
      computeNextRun({ frequency: 'daily', hour: 5, minute: 30 }, timeZone, new Date()).getTime() - Date.now()
    log.info('Next GeoIP update check scheduled', { delayMs })
    return delayMs
  },
  run: () => runScheduledGeoipUpdate(),
}
