import type { JobDefinition } from '@kobato/server/infra/job-scheduler'

import { createBackup, cleanupOldBackups } from '@kobato/server/domains/backup/backup'
import { DomainError } from '@kobato/server/infra/http/errors'
import { computeNextRun } from '@kobato/server/infra/job-timing'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('backup.scheduler')

export const backupJobDefinition: JobDefinition = {
  name: 'backup.scheduler',
  task: { key: 'backup', recordHistory: true },
  nextDelayMs: ({ settings }) => {
    const bundle = settings.bundle()
    if (!bundle) {
      log.warn('Settings not hydrated; backup schedule suspended')
      return null
    }
    const backupSettings = bundle.backup
    if (!backupSettings?.scheduled.enabled) {
      return null
    }
    const timeZone = bundle.siteIdentity?.timeZone ?? 'UTC'
    const nextRun = computeNextRun(backupSettings.scheduled, timeZone, new Date())
    const delayMs = nextRun.getTime() - Date.now()
    if (delayMs <= 0) {
      log.warn('Calculated next backup time is in the past; scheduling in 1 minute')
      return 60_000
    }
    log.info('Next backup scheduled', {
      at: nextRun.toISOString(),
      delayMs,
      frequency: backupSettings.scheduled.frequency,
    })
    return delayMs
  },
  run: async ({ runtime }) => {
    const db = runtime.db
    try {
      const result = await createBackup(db, runtime, null, { settings: runtime.settings.bundle() })
      log.info('Scheduled backup created', result)
      const backupSettings = runtime.settings.bundle()?.backup
      if (backupSettings?.retention.enabled) {
        await cleanupOldBackups(db, backupSettings.retention.days, runtime)
      }
    } catch (error) {
      if (error instanceof DomainError && error.code === 'CONFLICT') {
        log.info('Scheduled backup skipped; another backup is in progress')
        return
      }
      log.error('Scheduled backup job failed', { error })
    }
  },
}
