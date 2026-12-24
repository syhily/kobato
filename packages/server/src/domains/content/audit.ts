import type { AuditAction } from '@kobato/api/contracts/admin/audit'
import type { ContentType } from '@kobato/server/domains/content/schemas/revision'

export const CONTENT_AUDIT_ACTIONS: {
  [C in ContentType]: {
    created: `${C}_created`
    metaUpdated: `${C}_meta_updated`
    deleted: `${C}_deleted`
    restored: `${C}_restored`
    unpublished: `${C}_unpublished`
  }
} = {
  post: {
    created: 'post_created',
    metaUpdated: 'post_meta_updated',
    deleted: 'post_deleted',
    restored: 'post_restored',
    unpublished: 'post_unpublished',
  },
  page: {
    created: 'page_created',
    metaUpdated: 'page_meta_updated',
    deleted: 'page_deleted',
    restored: 'page_restored',
    unpublished: 'page_unpublished',
  },
} satisfies Record<ContentType, Record<string, AuditAction>>
