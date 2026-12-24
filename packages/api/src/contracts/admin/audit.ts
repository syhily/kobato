import { nullableVerbatimStringSchema, verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const AUDIT_ACTIONS = [
  'login',
  'credential_login_failed',
  'logout',
  'password_reset_requested',
  'password_reset_complete',
  'password_reset_sent',
  'password_changed',
  'session_revoked',
  'otp_sent',
  'otp_failed',
  'magic_link_sent',
  'login_method_changed',
  'passkey_registered',
  'passkey_deleted',
  'passkeys_cleared',
  'setup_restored',
  'user_soft_deleted',
  'user_restored',
  'user_updated',
  'user_muted',
  'user_unmuted',
  'user_role_changed',
  'author_invited',
  'author_invite_rolled_back',
  'comment_created',
  'comment_updated',
  'comment_own_updated',
  'comment_approved',
  'comment_deleted',
  'comment_delete_requested',
  'comment_delete_request_cancelled',
  'comment_delete_request_approved',
  'comment_delete_request_rejected',
  'comments_bulk_approved',
  'comments_bulk_deleted',
  'webmention_approved',
  'webmention_rejected',
  'webmention_verified',
  'settings_updated',
  'system_updated',
  'storage_migration_started',
  'storage_migration_cancel_requested',
  'storage_migration_resumed',
  'storage_migration_completed',
  'storage_migration_cancelled',
  'storage_migration_failed',
  'observability_connection_tested',
  'observability_assets_provisioned',
  'observability_provisioning_failed',
  'notification_direct_created',
  'notification_broadcast_created',
  'notification_admin_recalled',
  'notification_broadcast_recalled',
  'categories_reordered',
  'image_uploaded',
  'image_deleted',
  'image_note_updated',
  'music_added',
  'music_updated',
  'music_deleted',
  'backup_created',
  'backup_deleted',
  'backup_restored',
  'backup_downloaded',
  'branding_uploaded',
  'branding_cleared',
  'audit_archive_run',
  'audit_archive_run_failed',
  'cache_cleared',
  'search_reindexed',
  'body_projection_rebuilt',
  'test_mail_sent',
  'search',
  'maxmind_uploaded',
  'maxmind_remote_updated',
  'font_uploaded',
  'font_deleted',
  'font_slot_updated',
] as const
export type AuditActionLiteral = (typeof AUDIT_ACTIONS)[number]

export const AUDIT_SIMPLE_ENTITY_PREFIXES = ['tag', 'friend', 'category'] as const
export type AuditedSimpleEntity = (typeof AUDIT_SIMPLE_ENTITY_PREFIXES)[number]

export const AUDIT_CONTENT_PREFIXES = ['post', 'page'] as const
export type AuditContentPrefix = (typeof AUDIT_CONTENT_PREFIXES)[number]

type DerivedAuditAction =
  | { [E in AuditedSimpleEntity]: `${E}_created` | `${E}_updated` | `${E}_deleted` }[AuditedSimpleEntity]
  | {
      [C in AuditContentPrefix]:
        | `${C}_created`
        | `${C}_meta_updated`
        | `${C}_draft_saved`
        | `${C}_published`
        | `${C}_unpublished`
        | `${C}_deleted`
        | `${C}_restored`
    }[AuditContentPrefix]

export type AuditAction = AuditActionLiteral | DerivedAuditAction

const auditDetailsSchema: z.ZodType<Record<string, unknown> | null> = z.record(z.string(), z.json()).nullable()

export const auditLogItemDto = z.object({
  id: z.string().trim(),
  action: z.string().trim(),
  actorId: z.string().trim().nullable(),
  actorName: z.string().trim().nullable(),
  actorRole: z.string().trim().nullable(),
  resourceType: z.string().trim(),
  resourceId: z.string().trim().nullable(),
  details: auditDetailsSchema,
  detailsHtml: nullableVerbatimStringSchema,
  ipAddressMasked: z.string().trim().nullable(),
  userAgentMasked: z.string().trim().nullable(),
  createdAt: z.string().trim(),
})
export type AuditLogItemDto = z.output<typeof auditLogItemDto>

export const auditLogListInput = z.object({
  offset: z.int().min(0).default(0),
  limit: z.int().min(1).max(100).default(20),
  action: z.string().trim().max(50).optional(),
  resourceType: z.string().trim().max(50).optional(),
  actorId: z.string().trim().optional(),
  ip: z.string().trim().max(100).optional(),
  dateFrom: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  dateTo: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
})
export type AuditLogListInput = z.output<typeof auditLogListInput>

export const auditLogExportInput = auditLogListInput.omit({ offset: true, limit: true }).extend({
  includeFullIp: z.boolean().optional(),
})
export type AuditLogExportInput = z.output<typeof auditLogExportInput>

export const auditLogListOutput = z.object({
  items: z.array(auditLogItemDto),
  total: z.int(),
  hasMore: z.boolean(),
})
export type AuditLogListOutput = z.output<typeof auditLogListOutput>

export const auditLogActorDto = z.object({
  actorId: z.string().trim(),
  actorName: z.string().trim(),
  email: z.string().trim(),
})
export type AuditLogActorDto = z.output<typeof auditLogActorDto>

export const auditLogActorsOutput = z.array(auditLogActorDto)

export const auditLogExportOutput = verbatimStringSchema
export type AuditLogExportOutput = z.output<typeof auditLogExportOutput>
