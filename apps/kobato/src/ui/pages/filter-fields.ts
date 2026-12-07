import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { I18nValue } from '@kobato/sdk/document/I18nProvider'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { ListChecksIcon, UserIcon } from 'lucide-react'

import type { FilterFieldSpec, FilterQueryPatch } from '@/ui/design/components/filter-bar/types'
import type { ListFilterCodec } from '@/ui/design/lib/use-list-page'

import { deriveStatusQueryFields } from '@/ui/design/components/filter-bar/status-fields'
import { filtersToQueryRecord } from '@/ui/design/lib/use-filter-pills'

export type PageFilterFieldKey = 'status' | 'author'

export type PageStatusFilter = 'all' | 'published' | 'draft' | 'deleted'

export const PAGE_STATUS_OPTIONS: { value: string; labelId: UiMessageId }[] = [
  { value: 'published', labelId: 'admin.content.status.published' },
  { value: 'draft', labelId: 'admin.content.status.draft' },
  { value: 'deleted', labelId: 'admin.content.status.deleted' },
]

const PAGE_STATUS_FIELDS: Record<Exclude<PageStatusFilter, 'deleted'>, { published?: boolean }> = {
  all: {},
  published: { published: true },
  draft: { published: false },
}

export function deriveStatusFields(status: PageStatusFilter): {
  deletedStatus: 'all' | 'deleted' | 'normal'
  published?: boolean
} {
  return deriveStatusQueryFields(status, PAGE_STATUS_FIELDS)
}

export interface PagesFilterQuery {
  deletedStatus?: 'all' | 'deleted' | 'normal'
  published?: boolean
  authorId?: string
}

export function buildPageFilterFields(
  authors: readonly { id: string; name: string }[],
  t: I18nValue['t'],
): FilterFieldSpec<PageFilterFieldKey>[] {
  return [
    {
      key: 'status',
      label: t('admin.pages.filter.status'),
      icon: ListChecksIcon,
      kind: 'options',
      options: PAGE_STATUS_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelId) })),
      toQuery: (value) => unsafeCast<FilterQueryPatch>(deriveStatusFields(unsafeCast<PageStatusFilter>(value))),
    },
    {
      key: 'author',
      label: t('admin.pages.filter.author'),
      icon: UserIcon,
      kind: 'options',
      options: authors.map((u) => ({ value: u.id, label: u.name })),
      toQuery: (value) => ({ authorId: value }),
    },
  ]
}

export const pageFilterCodec: ListFilterCodec<PageFilterFieldKey, PagesFilterQuery> = {
  toQuery: (filters, fields) => unsafeCast<PagesFilterQuery>(filtersToQueryRecord(filters, fields)),
}
