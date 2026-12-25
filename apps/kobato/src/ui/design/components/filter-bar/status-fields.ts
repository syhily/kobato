import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import type { FilterQueryPatch } from '@/ui/design/components/filter-bar/types'

export function deriveStatusQueryFields(status: string, statusMap: Record<string, FilterQueryPatch>): FilterQueryPatch {
  if (status === 'deleted') {
    return { deletedStatus: 'deleted' }
  }
  return { deletedStatus: 'normal', ...statusMap[status] }
}

export interface StatusOptionSpec {
  value: string
  labelId: UiMessageId
}

export const PUBLISHED_STATUS_OPTION: StatusOptionSpec = {
  value: 'published',
  labelId: 'admin.content.status.published',
}
export const DRAFT_STATUS_OPTION: StatusOptionSpec = { value: 'draft', labelId: 'admin.content.status.draft' }
export const UNLISTED_STATUS_OPTION: StatusOptionSpec = {
  value: 'unlisted',
  labelId: 'admin.content.status.unlisted',
}
export const DELETED_STATUS_OPTION: StatusOptionSpec = { value: 'deleted', labelId: 'admin.content.status.deleted' }

export const POST_STATUS_OPTIONS: readonly StatusOptionSpec[] = [
  PUBLISHED_STATUS_OPTION,
  DRAFT_STATUS_OPTION,
  UNLISTED_STATUS_OPTION,
  DELETED_STATUS_OPTION,
]

export const PAGE_STATUS_OPTIONS: readonly StatusOptionSpec[] = [
  PUBLISHED_STATUS_OPTION,
  DRAFT_STATUS_OPTION,
  DELETED_STATUS_OPTION,
]

export const POST_STATUS_QUERY_MAP: Record<string, FilterQueryPatch> = {
  all: {},
  published: { published: true, visible: true },
  draft: { published: false },
  unlisted: { published: true, visible: false },
}

export const PAGE_STATUS_QUERY_MAP: Record<string, FilterQueryPatch> = {
  all: {},
  published: { published: true },
  draft: { published: false },
}
