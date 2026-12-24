import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { I18nValue } from '@kobato/sdk/document/I18nProvider'

import { ListChecksIcon, UserIcon } from 'lucide-react'
import z from 'zod'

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

export function deriveStatusFields(status: string): FilterQueryPatch {
  return deriveStatusQueryFields(status, PAGE_STATUS_FIELDS)
}

export const pagesFilterQuerySchema = z.object({
  deletedStatus: z.enum(['all', 'deleted', 'normal']).optional(),
  published: z.boolean().optional(),
  authorId: z.string().trim().optional(),
})
export type PagesFilterQuery = z.output<typeof pagesFilterQuerySchema>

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
      toQuery: (value) => deriveStatusFields(value),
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

export function buildPageFilterCodec(
  authors: readonly { id: string; name: string }[],
  t: I18nValue['t'],
): ListFilterCodec<PageFilterFieldKey, PagesFilterQuery> {
  const fields = buildPageFilterFields(authors, t)
  return {
    fields,
    toQuery: (filters) => pagesFilterQuerySchema.parse(filtersToQueryRecord(filters, fields)),
  }
}
