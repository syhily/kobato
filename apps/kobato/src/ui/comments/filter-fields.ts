import type { AdminCommentStatus } from '@kobato/api/contracts/admin/comments'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { I18nValue } from '@kobato/sdk/document/I18nProvider'

import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { CalendarIcon, FileTextIcon, ListChecksIcon, SearchIcon, UserIcon } from 'lucide-react'
import z from 'zod'

import type { FilterFieldSpec } from '@/ui/design/components/filter-bar/types'
import type { ListFilterCodec } from '@/ui/design/lib/use-list-page'

import { resolveSingleDateFilterBounds } from '@/ui/design/components/filter-bar/date-filter'
import { TEXT_FILTER_OPERATORS } from '@/ui/design/components/filter-bar/text-filter'
import { createFilterUrlCodec } from '@/ui/design/components/filter-bar/url-codec'
import { filtersToQueryRecord } from '@/ui/design/lib/use-filter-pills'

export type CommentFilterFieldKey = 'status' | 'page' | 'author' | 'text' | 'date'

export const STATUS_OPTIONS = [
  { value: 'pending', labelId: 'admin.comments.filter.status.pending' },
  { value: 'approved', labelId: 'admin.comments.filter.status.approved' },
  { value: 'deleteRequested', labelId: 'admin.comments.filter.status.deleteRequested' },
] as const satisfies readonly { value: Exclude<AdminCommentStatus, 'all'>; labelId: UiMessageId }[]

export const commentsFilterQuerySchema = z.object({
  pageKey: z.string().trim().optional(),
  userId: z.string().trim().optional(),
  status: z.enum(['pending', 'approved', 'deleteRequested']).optional(),
  q: z.string().trim().optional(),
  match: z.enum(['contains', 'does-not-contain']).optional(),
  createdAfter: z.string().trim().optional(),
  createdBefore: z.string().trim().optional(),
})
export type CommentsFilterQuery = z.output<typeof commentsFilterQuerySchema>

export function buildCommentFilterFields(t: I18nValue['t']): FilterFieldSpec<CommentFilterFieldKey>[] {
  return [
    {
      key: 'status',
      label: t('admin.comments.filter.status'),
      icon: ListChecksIcon,
      kind: 'options',
      options: STATUS_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelId) })),
      toQuery: (value) => (value === 'all' ? {} : { status: value }),
    },
    {
      key: 'page',
      label: t('admin.comments.filter.page'),
      icon: FileTextIcon,
      kind: 'search',
      queryOptions: (query) =>
        orpcQuery.admin.comments.searchPages.queryOptions({
          input: query ? { q: query } : {},
        }),
      select: (data: { pages: { key: string; title: string | null }[] }) =>
        data.pages.map((p) => ({ value: p.key, label: p.title || t('admin.comments.filter.noTitle') })),
      resolveOptions: (value) =>
        orpcQuery.admin.comments.searchPages.queryOptions({
          input: { key: value },
        }),
      placeholder: t('admin.comments.filter.allPages'),
      inputPlaceholder: t('admin.comments.filter.searchPages'),
      emptyMessage: t('admin.comments.filter.noPages'),
      toQuery: (value) => (value ? { pageKey: value } : {}),
    },
    {
      key: 'author',
      label: t('admin.comments.filter.author'),
      icon: UserIcon,
      kind: 'search',
      queryOptions: (query) =>
        orpcQuery.admin.comments.searchAuthors.queryOptions({
          input: query ? { q: query } : {},
        }),
      select: (data: { authors: { id: string; name: string }[] }) =>
        data.authors.map((a) => ({ value: a.id, label: a.name })),
      resolveOptions: (value) =>
        orpcQuery.admin.comments.searchAuthors.queryOptions({
          input: { ids: value },
        }),
      placeholder: t('admin.comments.filter.allAuthors'),
      inputPlaceholder: t('admin.comments.filter.searchAuthors'),
      emptyMessage: t('admin.comments.filter.noAuthors'),
      toQuery: (value) => (value ? { userId: value } : {}),
    },
    {
      key: 'text',
      label: t('admin.comments.filter.text'),
      icon: SearchIcon,
      kind: 'text',
      inputAria: t('admin.comments.filter.searchTextAria'),
      inputPlaceholder: t('admin.comments.filter.searchTextPlaceholder'),
      operators: TEXT_FILTER_OPERATORS.map((operator) => ({
        value: operator.value,
        label: t(operator.labelId),
      })),
      toQuery: ({ op, value }) => (value ? { q: value, match: op } : {}),
    },
    {
      key: 'date',
      label: t('admin.comments.filter.date'),
      icon: CalendarIcon,
      kind: 'date-single',
      toQuery: (value) => {
        const bounds = resolveSingleDateFilterBounds(value)
        return {
          ...(bounds.after ? { createdAfter: bounds.after } : {}),
          ...(bounds.before ? { createdBefore: bounds.before } : {}),
        }
      },
    },
  ]
}

const commentUrlCodec = createFilterUrlCodec<CommentFilterFieldKey>({
  preserveUnrelated: false,
  writeOrder: 'filters',
  equality: 'serialized',
  descriptors: [
    {
      kind: 'status',
      field: 'status',
      param: 'status',
      options: STATUS_OPTIONS,
      unknownStatus: 'keep',
    },
    { kind: 'value', field: 'page', param: 'pageKey' },
    { kind: 'value', field: 'author', param: 'userId' },
    {
      kind: 'text',
      field: 'text',
      qParam: 'q',
      matchParam: 'match',
      defaultOp: 'contains',
      trimRead: false,
      trimWrite: false,
    },
    { kind: 'singleDate', field: 'date', dateParam: 'date', opParam: 'dateOp' },
  ],
})

export const commentFiltersFromSearch = commentUrlCodec.fromSearch
export const parseCommentFiltersFromSearchParams = commentUrlCodec.fromSearchParams
export const commentFiltersToSearch = commentUrlCodec.toSearch

export function buildCommentFilterCodec(
  t: I18nValue['t'],
): ListFilterCodec<CommentFilterFieldKey, CommentsFilterQuery> {
  const fields = buildCommentFilterFields(t)
  return {
    fields,
    toQuery: (filters) => commentsFilterQuerySchema.parse(filtersToQueryRecord(filters, fields)),
    url: {
      fromSearch: commentFiltersFromSearch,
      toSearch: commentFiltersToSearch,
    },
  }
}
