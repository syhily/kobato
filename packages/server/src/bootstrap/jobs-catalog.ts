import type { JobDefinition } from '@kobato/server/infra/job-scheduler'

import { analyticsMaintenanceJobDefinition } from '@kobato/server/bootstrap/analytics-lifecycle'
import { auditArchiveJobDefinition } from '@kobato/server/bootstrap/schedulers/audit-scheduler'
import { backupJobDefinition } from '@kobato/server/bootstrap/schedulers/backup-scheduler'
import { geoipUpdateJobDefinition } from '@kobato/server/bootstrap/schedulers/geoip-update-scheduler'
import {
  webmentionsInboxJobDefinition,
  webmentionsOutboxJobDefinition,
  webmentionsReverifyJobDefinition,
} from '@kobato/server/bootstrap/schedulers/webmentions-scheduler'
import { pendingUploadSweepJob } from '@kobato/server/domains/backup/pending-uploads'
import { likeTokenSweepJob } from '@kobato/server/domains/engagement/likes'
import { tokenPurgeJob } from '@kobato/server/domains/identity/token-purge-scheduler'
import { scheduledPublishJobDefinition } from '@kobato/server/domains/publishing/scheduled-publish'
import { kvMaintenanceJob } from '@kobato/server/infra/cache/kv-maintenance'
import { dbMaintenanceJob } from '@kobato/server/infra/db/maintenance'
import { stagedUploadsSweepJob } from '@kobato/server/infra/uploads/staged-uploads'

export const BUILTIN_JOBS: readonly JobDefinition[] = [
  auditArchiveJobDefinition,
  analyticsMaintenanceJobDefinition,
  backupJobDefinition,
  geoipUpdateJobDefinition,
  webmentionsInboxJobDefinition,
  webmentionsOutboxJobDefinition,
  webmentionsReverifyJobDefinition,
  pendingUploadSweepJob,
  likeTokenSweepJob,
  tokenPurgeJob,
  scheduledPublishJobDefinition,
  kvMaintenanceJob,
  dbMaintenanceJob,
  stagedUploadsSweepJob,
]
