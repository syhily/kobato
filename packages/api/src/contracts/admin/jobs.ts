import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { Assert, Equals } from '@kobato/api/floor/utils/type-equals'

import { storageMigrationStatusDto } from '@kobato/api/contracts/admin/storage'
import { isoDateTime, nullableIsoDateTime } from '@kobato/api/contracts/primitives'
import { uiMessageIdSchema } from '@kobato/api/floor/i18n/ui-message-id'
import z from 'zod'

export const JOB_RUN_TRIGGERS = ['scheduled', 'manual'] as const
export type JobRunTrigger = (typeof JOB_RUN_TRIGGERS)[number]

export const JOB_RUN_STATUSES = ['running', 'success', 'failed', 'cancelled'] as const
export type JobRunStatus = (typeof JOB_RUN_STATUSES)[number]

export const JOB_RUN_ERROR_PROCESS_RESTART = 'process-restart'
export const JOB_RUN_ERROR_CODES = [JOB_RUN_ERROR_PROCESS_RESTART] as const
export type JobRunErrorCode = (typeof JOB_RUN_ERROR_CODES)[number]

export const TASK_KEYS = [
  'backup',
  'audit-archive',
  'storage-migration',
  'scheduled-publish',
  'webmention-outbox',
  'webmention-inbox',
  'webmention-reverify',
  'token-purge',
  'kv-sweep',
  'db-maintenance',
  'analytics-retention',
  'geoip-update',
] as const
export type TaskKey = (typeof TASK_KEYS)[number]

export type TaskKind = 'scheduled' | 'queue' | 'on-demand'
export type TaskGroup = 'content' | 'system' | 'maintenance'

export interface TaskCatalogEntry {
  key: TaskKey
  label: UiMessageId
  description: UiMessageId
  kind: TaskKind
  group: TaskGroup
  scheduleHint: UiMessageId
}

export const TASK_CATALOG = [
  {
    key: 'backup',
    label: 'admin.tasks.task.backup.label',
    description: 'admin.tasks.task.backup.description',
    kind: 'scheduled',
    group: 'system',
    scheduleHint: 'admin.tasks.task.backup.schedule',
  },
  {
    key: 'audit-archive',
    label: 'admin.tasks.task.auditArchive.label',
    description: 'admin.tasks.task.auditArchive.description',
    kind: 'scheduled',
    group: 'system',
    scheduleHint: 'admin.tasks.task.auditArchive.schedule',
  },
  {
    key: 'storage-migration',
    label: 'admin.tasks.task.storageMigration.label',
    description: 'admin.tasks.task.storageMigration.description',
    kind: 'on-demand',
    group: 'system',
    scheduleHint: 'admin.tasks.task.storageMigration.schedule',
  },
  {
    key: 'scheduled-publish',
    label: 'admin.tasks.task.scheduledPublish.label',
    description: 'admin.tasks.task.scheduledPublish.description',
    kind: 'scheduled',
    group: 'content',
    scheduleHint: 'admin.tasks.task.scheduledPublish.schedule',
  },
  {
    key: 'webmention-outbox',
    label: 'admin.tasks.task.webmentionOutbox.label',
    description: 'admin.tasks.task.webmentionOutbox.description',
    kind: 'queue',
    group: 'content',
    scheduleHint: 'admin.tasks.task.webmentionOutbox.schedule',
  },
  {
    key: 'webmention-inbox',
    label: 'admin.tasks.task.webmentionInbox.label',
    description: 'admin.tasks.task.webmentionInbox.description',
    kind: 'queue',
    group: 'content',
    scheduleHint: 'admin.tasks.task.webmentionInbox.schedule',
  },
  {
    key: 'webmention-reverify',
    label: 'admin.tasks.task.webmentionReverify.label',
    description: 'admin.tasks.task.webmentionReverify.description',
    kind: 'queue',
    group: 'content',
    scheduleHint: 'admin.tasks.task.webmentionReverify.schedule',
  },
  {
    key: 'token-purge',
    label: 'admin.tasks.task.tokenPurge.label',
    description: 'admin.tasks.task.tokenPurge.description',
    kind: 'scheduled',
    group: 'maintenance',
    scheduleHint: 'admin.tasks.task.tokenPurge.schedule',
  },
  {
    key: 'kv-sweep',
    label: 'admin.tasks.task.kvSweep.label',
    description: 'admin.tasks.task.kvSweep.description',
    kind: 'scheduled',
    group: 'maintenance',
    scheduleHint: 'admin.tasks.task.kvSweep.schedule',
  },
  {
    key: 'db-maintenance',
    label: 'admin.tasks.task.dbMaintenance.label',
    description: 'admin.tasks.task.dbMaintenance.description',
    kind: 'scheduled',
    group: 'maintenance',
    scheduleHint: 'admin.tasks.task.dbMaintenance.schedule',
  },
  {
    key: 'analytics-retention',
    label: 'admin.tasks.task.analyticsRetention.label',
    description: 'admin.tasks.task.analyticsRetention.description',
    kind: 'scheduled',
    group: 'maintenance',
    scheduleHint: 'admin.tasks.task.analyticsRetention.schedule',
  },
  {
    key: 'geoip-update',
    label: 'admin.tasks.task.geoipUpdate.label',
    description: 'admin.tasks.task.geoipUpdate.description',
    kind: 'scheduled',
    group: 'maintenance',
    scheduleHint: 'admin.tasks.task.geoipUpdate.schedule',
  },
] as const satisfies readonly TaskCatalogEntry[]

type _TaskCatalogKeyParity = Assert<Equals<TaskKey, (typeof TASK_CATALOG)[number]['key']>>

export const jobRunDto = z.object({
  id: z.int(),
  taskKey: z.string().trim(),
  trigger: z.enum(JOB_RUN_TRIGGERS),
  status: z.enum(JOB_RUN_STATUSES),
  startedAt: isoDateTime,
  finishedAt: nullableIsoDateTime,
  durationMs: z.number().nullable(),
  error: z.string().trim().nullable(),
})
export type JobRunDto = z.output<typeof jobRunDto>

export const taskLiveStateDto = z.object({
  suspended: z.boolean(),
  nextRunAt: nullableIsoDateTime,
  running: z.boolean(),
})
export type TaskLiveStateDto = z.output<typeof taskLiveStateDto>

export const queueTaskStatsDto = z.object({
  depth: z.int(),
  nextDueAt: nullableIsoDateTime,
  attentionCount: z.int().nullable(),
})
export type QueueTaskStatsDto = z.output<typeof queueTaskStatsDto>

export const jobSummaryDto = z.object({
  taskKey: z.enum(TASK_KEYS),
  label: uiMessageIdSchema,
  description: uiMessageIdSchema,
  kind: z.enum(['scheduled', 'queue', 'on-demand']),
  group: z.enum(['content', 'system', 'maintenance']),
  scheduleHint: uiMessageIdSchema,
  liveState: taskLiveStateDto.nullable(),
  lastRun: jobRunDto.nullable(),
  queue: queueTaskStatsDto.nullable(),
})
export type JobSummaryDto = z.output<typeof jobSummaryDto>

export const jobsListDto = z.object({
  tasks: z.array(jobSummaryDto),
  storageMigration: storageMigrationStatusDto,
})
export type JobsListDto = z.output<typeof jobsListDto>

export const jobHistoryInput = z.object({
  taskKey: z.enum(TASK_KEYS),
  offset: z.int().min(0).default(0),
  limit: z.int().min(1).max(100).default(20),
})
export type JobHistoryInput = z.output<typeof jobHistoryInput>

export const jobHistoryOutput = z.object({
  items: z.array(jobRunDto),
  total: z.int(),
  hasMore: z.boolean(),
})
export type JobHistoryOutput = z.output<typeof jobHistoryOutput>
