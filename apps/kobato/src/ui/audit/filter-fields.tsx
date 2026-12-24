import type { AuditAction, AuditLogActorDto } from '@kobato/api/contracts/admin/audit'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { I18nValue } from '@kobato/sdk/document/I18nProvider'

import { CalendarIcon, ListChecksIcon, NetworkIcon, SearchIcon, UserIcon } from 'lucide-react'
import z from 'zod'

import type { FilterFieldSpec, FilterOptionItem } from '@/ui/design/components/filter-bar/types'
import type { ListFilterCodec } from '@/ui/design/lib/use-list-page'

import { filtersToQueryRecord } from '@/ui/design/lib/use-filter-pills'

export type AuditLogFilterFieldKey = 'action' | 'resourceType' | 'actor' | 'ip' | 'date'

export const auditFilterQuerySchema = z.object({
  action: z.string().trim().optional(),
  resourceType: z.string().trim().optional(),
  actorId: z.string().trim().optional(),
  ip: z.string().trim().optional(),
  dateFrom: z.string().trim().optional(),
  dateTo: z.string().trim().optional(),
})
export type AuditFilterQuery = z.output<typeof auditFilterQuerySchema>

export const AUDIT_ACTION_LABELS: Record<AuditAction, UiMessageId> = {
  login: 'admin.audit.action.login',
  credential_login_failed: 'admin.audit.action.credential_login_failed',
  logout: 'admin.audit.action.logout',
  password_reset_requested: 'admin.audit.action.password_reset_requested',
  password_reset_complete: 'admin.audit.action.password_reset_complete',
  password_reset_sent: 'admin.audit.action.password_reset_sent',
  password_changed: 'admin.audit.action.password_changed',
  session_revoked: 'admin.audit.action.session_revoked',
  otp_sent: 'admin.audit.action.otp_sent',
  otp_failed: 'admin.audit.action.otp_failed',
  magic_link_sent: 'admin.audit.action.magic_link_sent',
  login_method_changed: 'admin.audit.action.login_method_changed',
  passkey_registered: 'admin.audit.action.passkey_registered',
  passkey_deleted: 'admin.audit.action.passkey_deleted',
  passkeys_cleared: 'admin.audit.action.passkeys_cleared',
  setup_restored: 'admin.audit.action.setup_restored',
  user_soft_deleted: 'admin.audit.action.user_soft_deleted',
  user_restored: 'admin.audit.action.user_restored',
  user_updated: 'admin.audit.action.user_updated',
  user_muted: 'admin.audit.action.user_muted',
  user_unmuted: 'admin.audit.action.user_unmuted',
  user_role_changed: 'admin.audit.action.user_role_changed',
  author_invited: 'admin.audit.action.author_invited',
  author_invite_rolled_back: 'admin.audit.action.author_invite_rolled_back',
  post_created: 'admin.audit.action.post_created',
  post_meta_updated: 'admin.audit.action.post_meta_updated',
  post_draft_saved: 'admin.audit.action.post_draft_saved',
  post_published: 'admin.audit.action.post_published',
  post_unpublished: 'admin.audit.action.post_unpublished',
  post_deleted: 'admin.audit.action.post_deleted',
  post_restored: 'admin.audit.action.post_restored',
  page_created: 'admin.audit.action.page_created',
  page_meta_updated: 'admin.audit.action.page_meta_updated',
  page_draft_saved: 'admin.audit.action.page_draft_saved',
  page_published: 'admin.audit.action.page_published',
  page_unpublished: 'admin.audit.action.page_unpublished',
  page_deleted: 'admin.audit.action.page_deleted',
  page_restored: 'admin.audit.action.page_restored',
  comment_created: 'admin.audit.action.comment_created',
  comment_updated: 'admin.audit.action.comment_updated',
  comment_own_updated: 'admin.audit.action.comment_own_updated',
  comment_approved: 'admin.audit.action.comment_approved',
  comment_deleted: 'admin.audit.action.comment_deleted',
  comment_delete_requested: 'admin.audit.action.comment_delete_requested',
  comment_delete_request_cancelled: 'admin.audit.action.comment_delete_request_cancelled',
  comment_delete_request_approved: 'admin.audit.action.comment_delete_request_approved',
  comment_delete_request_rejected: 'admin.audit.action.comment_delete_request_rejected',
  comments_bulk_approved: 'admin.audit.action.comments_bulk_approved',
  comments_bulk_deleted: 'admin.audit.action.comments_bulk_deleted',
  webmention_approved: 'admin.audit.action.webmention_approved',
  webmention_rejected: 'admin.audit.action.webmention_rejected',
  webmention_verified: 'admin.audit.action.webmention_verified',
  settings_updated: 'admin.audit.action.settings_updated',
  system_updated: 'admin.audit.action.system_updated',
  storage_migration_started: 'admin.audit.action.storage_migration_started',
  storage_migration_cancel_requested: 'admin.audit.action.storage_migration_cancel_requested',
  storage_migration_resumed: 'admin.audit.action.storage_migration_resumed',
  storage_migration_completed: 'admin.audit.action.storage_migration_completed',
  storage_migration_cancelled: 'admin.audit.action.storage_migration_cancelled',
  storage_migration_failed: 'admin.audit.action.storage_migration_failed',
  observability_connection_tested: 'admin.audit.action.observability_connection_tested',
  observability_assets_provisioned: 'admin.audit.action.observability_assets_provisioned',
  observability_provisioning_failed: 'admin.audit.action.observability_provisioning_failed',
  notification_direct_created: 'admin.audit.action.notification_direct_created',
  notification_broadcast_created: 'admin.audit.action.notification_broadcast_created',
  notification_admin_recalled: 'admin.audit.action.notification_admin_recalled',
  notification_broadcast_recalled: 'admin.audit.action.notification_broadcast_recalled',
  friend_created: 'admin.audit.action.friend_created',
  friend_updated: 'admin.audit.action.friend_updated',
  friend_deleted: 'admin.audit.action.friend_deleted',
  category_created: 'admin.audit.action.category_created',
  category_updated: 'admin.audit.action.category_updated',
  category_deleted: 'admin.audit.action.category_deleted',
  categories_reordered: 'admin.audit.action.categories_reordered',
  tag_created: 'admin.audit.action.tag_created',
  tag_updated: 'admin.audit.action.tag_updated',
  tag_deleted: 'admin.audit.action.tag_deleted',
  image_uploaded: 'admin.audit.action.image_uploaded',
  image_deleted: 'admin.audit.action.image_deleted',
  image_note_updated: 'admin.audit.action.image_note_updated',
  music_added: 'admin.audit.action.music_added',
  music_updated: 'admin.audit.action.music_updated',
  music_deleted: 'admin.audit.action.music_deleted',
  backup_created: 'admin.audit.action.backup_created',
  backup_deleted: 'admin.audit.action.backup_deleted',
  backup_restored: 'admin.audit.action.backup_restored',
  backup_downloaded: 'admin.audit.action.backup_downloaded',
  branding_uploaded: 'admin.audit.action.branding_uploaded',
  branding_cleared: 'admin.audit.action.branding_cleared',
  audit_archive_run: 'admin.audit.action.audit_archive_run',
  audit_archive_run_failed: 'admin.audit.action.audit_archive_run_failed',
  cache_cleared: 'admin.audit.action.cache_cleared',
  search_reindexed: 'admin.audit.action.search_reindexed',
  body_projection_rebuilt: 'admin.audit.action.body_projection_rebuilt',
  test_mail_sent: 'admin.audit.action.test_mail_sent',
  search: 'admin.audit.action.search',
  maxmind_uploaded: 'admin.audit.action.maxmind_uploaded',
  maxmind_remote_updated: 'admin.audit.action.maxmind_remote_updated',
  font_uploaded: 'admin.audit.action.font_uploaded',
  font_deleted: 'admin.audit.action.font_deleted',
  font_slot_updated: 'admin.audit.action.font_slot_updated',
}

export const ACTION_OPTIONS: readonly { value: string; labelId: UiMessageId }[] = Object.entries(
  AUDIT_ACTION_LABELS,
).map(([value, labelId]) => ({ value, labelId }))

export const RESOURCE_TYPE_OPTIONS: readonly { value: string; labelId: UiMessageId }[] = [
  { value: 'user', labelId: 'admin.audit.resource.user' },
  { value: 'session', labelId: 'admin.audit.resource.session' },
  { value: 'post', labelId: 'admin.audit.resource.post' },
  { value: 'page', labelId: 'admin.audit.resource.page' },
  { value: 'comment', labelId: 'admin.audit.resource.comment' },
  { value: 'webmention', labelId: 'admin.audit.resource.webmention' },
  { value: 'setting', labelId: 'admin.audit.resource.setting' },
  { value: 'system', labelId: 'admin.audit.resource.system' },
  { value: 'friend', labelId: 'admin.audit.resource.friend' },
  { value: 'category', labelId: 'admin.audit.resource.category' },
  { value: 'tag', labelId: 'admin.audit.resource.tag' },
  { value: 'image', labelId: 'admin.audit.resource.image' },
  { value: 'music', labelId: 'admin.audit.resource.music' },
  { value: 'backup', labelId: 'admin.audit.resource.backup' },
  { value: 'cache', labelId: 'admin.audit.resource.cache' },
  { value: 'search', labelId: 'admin.audit.resource.search' },
  { value: 'mail', labelId: 'admin.audit.resource.mail' },
  { value: 'audit_log', labelId: 'admin.audit.resource.audit_log' },
  { value: 'branding', labelId: 'admin.audit.resource.branding' },
]

function renderActorOption(option: FilterOptionItem) {
  return (
    <>
      <UserIcon className="size-4 shrink-0 text-muted-foreground" />
      <span className="truncate">{option.label}</span>
    </>
  )
}

export function buildAuditFilterFields(
  actors: AuditLogActorDto[],
  t: I18nValue['t'],
): FilterFieldSpec<AuditLogFilterFieldKey>[] {
  return [
    {
      key: 'action',
      label: t('admin.audit.filter.action'),
      icon: ListChecksIcon,
      kind: 'options',
      options: ACTION_OPTIONS.map((o) => ({
        value: o.value,
        label: t(o.labelId),
      })),
      searchable: true,
      searchPlaceholder: t('admin.audit.filter.searchAction'),
      toQuery: (value) => (value ? { action: value } : {}),
    },
    {
      key: 'resourceType',
      label: t('admin.audit.filter.resourceType'),
      icon: SearchIcon,
      kind: 'options',
      options: RESOURCE_TYPE_OPTIONS.map((o) => ({
        value: o.value,
        label: t(o.labelId),
      })),
      searchable: true,
      searchPlaceholder: t('admin.audit.filter.searchResource'),
      toQuery: (value) => (value ? { resourceType: value } : {}),
    },
    {
      key: 'actor',
      label: t('admin.audit.filter.actor'),
      icon: UserIcon,
      kind: 'options',
      options: actors.map((a) => ({ value: a.actorId, label: a.email || a.actorName || a.actorId })),
      searchable: true,
      searchPlaceholder: t('admin.audit.filter.searchActor'),
      searchEmptyMessage: t('admin.audit.filter.noActor'),
      renderOption: renderActorOption,
      toQuery: (value) => (value ? { actorId: value } : {}),
    },
    {
      key: 'ip',
      label: t('admin.audit.filter.ip'),
      icon: NetworkIcon,
      kind: 'freetext',
      placeholder: t('admin.audit.filter.ipPlaceholder'),
      toQuery: (value) => (value ? { ip: value } : {}),
    },
    {
      key: 'date',
      label: t('admin.audit.filter.date'),
      icon: CalendarIcon,
      kind: 'date-range',
      toQuery: ({ from, to }) => ({
        ...(from ? { dateFrom: from } : {}),
        ...(to ? { dateTo: to } : {}),
      }),
    },
  ]
}

export function buildAuditFilterCodec(
  actors: AuditLogActorDto[],
  t: I18nValue['t'],
): ListFilterCodec<AuditLogFilterFieldKey, AuditFilterQuery> {
  const fields = buildAuditFilterFields(actors, t)
  return {
    fields,
    toQuery: (filters) => auditFilterQuerySchema.parse(filtersToQueryRecord(filters, fields)),
  }
}
