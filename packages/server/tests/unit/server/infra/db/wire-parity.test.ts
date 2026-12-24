import { NOTIFICATION_KINDS } from '@kobato/api/contracts/account/notifications'
import { LOGIN_METHODS, loginMethodSchema } from '@kobato/api/contracts/account/self'
import { STORAGE_MIGRATION_DIRECTIONS, STORAGE_MIGRATION_PERSISTED_PHASES } from '@kobato/api/contracts/admin/storage'
import {
  WEBMENTION_OUTBOX_STATUSES,
  WEBMENTION_STATUSES,
  WEBMENTION_VERIFY_STATUSES,
} from '@kobato/api/contracts/admin/webmentions'
import { WEBMENTION_TYPES } from '@kobato/api/contracts/public/webmentions'
import { jobRun } from '@kobato/db/sqlite/schema/job-run'
import { notification } from '@kobato/db/sqlite/schema/notification'
import { storageMigration } from '@kobato/db/sqlite/schema/storage-migration'
import { webmention, webmentionOutbox } from '@kobato/db/sqlite/schema/webmention'
import { getTableConfig, SQLiteDialect } from 'drizzle-orm/sqlite-core'
import { describe, expect, it } from 'vitest'

function checkInList(table: Parameters<typeof getTableConfig>[0], checkName: string): string[] {
  const config = getTableConfig(table)
  const constraint = config.checks.find((entry) => entry.name === checkName)
  if (constraint === undefined) {
    throw new Error(`missing check constraint ${checkName}`)
  }
  const raw = new SQLiteDialect().sqlToQuery(constraint.value).sql
  const inner = /\bIN\s*\(([^)]+)\)\s*$/.exec(raw)?.[1]
  if (inner === undefined) {
    throw new Error(`expected IN (...) SQL for ${checkName}, got ${raw}`)
  }
  return inner.split(',').map((literal) => literal.trim().replace(/^'|'$/g, ''))
}

describe('db ↔ contracts wire parity', () => {
  it('persistence column enum lists are driven by the contract vocabulary', () => {
    expect(loginMethodSchema.options).toEqual([...LOGIN_METHODS])
    expect(webmention.status.enumValues).toEqual([...WEBMENTION_STATUSES])
    expect(webmention.type.enumValues).toEqual([...WEBMENTION_TYPES])
    expect(webmention.verificationStatus.enumValues).toEqual([...WEBMENTION_VERIFY_STATUSES])
    expect(webmentionOutbox.status.enumValues).toEqual([...WEBMENTION_OUTBOX_STATUSES])
  })

  it('SQL CHECK constraints enforce the exact contract vocabularies', () => {
    expect(checkInList(webmention, 'webmention_status_chk')).toEqual([...WEBMENTION_STATUSES])
    expect(checkInList(webmention, 'webmention_type_chk')).toEqual([...WEBMENTION_TYPES])
    expect(checkInList(webmentionOutbox, 'webmention_outbox_status_chk')).toEqual([...WEBMENTION_OUTBOX_STATUSES])
    expect(checkInList(jobRun, 'job_run_status_chk')).toEqual(['running', 'success', 'failed', 'cancelled'])
    expect(checkInList(notification, 'notification_kind_chk')).toEqual([...NOTIFICATION_KINDS])
    expect(checkInList(storageMigration, 'storage_migration_direction_chk')).toEqual([...STORAGE_MIGRATION_DIRECTIONS])
    expect(checkInList(storageMigration, 'storage_migration_phase_chk')).toEqual([
      ...STORAGE_MIGRATION_PERSISTED_PHASES,
    ])
  })
})
