import type { AdminCommentStatus, CommentTextMatch } from '@kobato/api/contracts/admin/comments'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { I18nValue } from '@kobato/sdk/document/I18nProvider'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { CalendarIcon, FileTextIcon, ListChecksIcon, SearchIcon, UserIcon } from 'lucide-react'

import type { ActiveFilter } from '@/ui/design/components/filter-bar/filter-pills-reducer'
import type { FilterFieldSpec } from '@/ui/design/components/filter-bar/types'
import type { ListFilterCodec } from '@/ui/design/lib/use-list-page'

import {
  DEFAULT_SINGLE_DATE_OPERATOR,
  isSingleDateFilterOperator,
  resolveSingleDateFilterBounds,
  singleDateFilterLabel,
} from '@/ui/design/components/filter-bar/date-filter'
import { parseTextFilterValue, textFilterValueLabel } from '@/ui/design/components/filter-bar/text-filter'
import { filtersToQuery } from '@/ui/design/lib/use-filter-pills'

export type CommentFilterFieldKey = 'status' | 'page' | 'author' | 'text' | 'date'

export type TextFilterOperator = CommentTextMatch

export const TEXT_FILTER_OPERATORS = [
  { value: 'contains', labelId: 'admin.comments.filter.contains' },
  { value: 'does-not-contain', labelId: 'admin.comments.filter.doesNotContain' },
] as const satisfies readonly { value: CommentTextMatch; labelId: UiMessageId }[]

export const DEFAULT_TEXT_OPERATOR: TextFilterOperator = 'contains'

export function isTextFilterOperator(value: unknown): value is TextFilterOperator {
  return TEXT_FILTER_OPERATORS.some((operator) => operator.value === value)
}

export interface TextFilterValue {
  op: TextFilterOperator
  value: string
}

export function parseTextFilter(value: string | undefined): TextFilterValue | null {
  const parsed = parseTextFilterValue(value, TEXT_FILTER_OPERATORS)
  return parsed ? { op: unsafeCast<TextFilterOperator>(parsed.op), value: parsed.value } : null
}

export function textFilterLabel(v: TextFilterValue, t: I18nValue['t']): string {
  return textFilterValueLabel(
    v,
    TEXT_FILTER_OPERATORS.map((operator) => ({ value: operator.value, label: t(operator.labelId) })),
    t,
  )
}

export const STATUS_OPTIONS = [
  { value: 'pending', labelId: 'admin.comments.filter.status.pending' },
  { value: 'approved', labelId: 'admin.comments.filter.status.approved' },
  { value: 'deleteRequested', labelId: 'admin.comments.filter.status.deleteRequested' },
] as const satisfies readonly { value: Exclude<AdminCommentStatus, 'all'>; labelId: UiMessageId }[]

export interface CommentsFilterQuery {
  pageKey?: string
  userId?: string
  status?: Exclude<AdminCommentStatus, 'all'>
  q?: string
  match?: TextFilterOperator
  createdAfter?: string
  createdBefore?: string
}

interface SearchPagesData {
  pages: { key: string; title: string | null }[]
}

interface SearchAuthorsData {
  authors: { id: string; name: string }[]
}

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
      select: (data: SearchPagesData) =>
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
      select: (data: SearchAuthorsData) => data.authors.map((a) => ({ value: a.id, label: a.name })),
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
      toQuery: ({ op, value }) => (value ? { q: value, match: unsafeCast<TextFilterOperator>(op) } : {}),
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

export function parseCommentFiltersFromSearchParams(
  searchParams: URLSearchParams,
  t: I18nValue['t'],
): ActiveFilter<CommentFilterFieldKey>[] {
  const filters: ActiveFilter<CommentFilterFieldKey>[] = []

  const status = searchParams.get('status')
  if (status && status !== 'all') {
    const statusOption = STATUS_OPTIONS.find((option) => option.value === status)
    filters.push({
      field: 'status',
      value: status,
      label: statusOption ? t(statusOption.labelId) : status,
    })
  }

  const pageKey = searchParams.get('pageKey')
  if (pageKey) {
    filters.push({ field: 'page', value: pageKey, label: pageKey })
  }

  const userId = searchParams.get('userId')
  if (userId) {
    filters.push({ field: 'author', value: userId, label: userId })
  }

  const q = searchParams.get('q')
  const matchRaw = searchParams.get('match')
  if (q) {
    const op = isTextFilterOperator(matchRaw) ? matchRaw : 'contains'
    const value = JSON.stringify({ op, value: q })
    filters.push({ field: 'text', value, label: textFilterLabel({ value: q, op }, t) })
  }

  const date = searchParams.get('date')
  const dateOp = searchParams.get('dateOp')
  if (date && isSingleDateFilterOperator(dateOp)) {
    const value = JSON.stringify({ date, op: dateOp })
    filters.push({ field: 'date', value, label: singleDateFilterLabel({ date, op: dateOp }, t) })
  } else if (date) {
    const value = JSON.stringify({ date, op: DEFAULT_SINGLE_DATE_OPERATOR })
    filters.push({ field: 'date', value, label: singleDateFilterLabel({ date, op: DEFAULT_SINGLE_DATE_OPERATOR }, t) })
  }

  return filters
}

export function commentFiltersFromSearch(search: string, t: I18nValue['t']): ActiveFilter<CommentFilterFieldKey>[] {
  return parseCommentFiltersFromSearchParams(new URLSearchParams(search), t)
}

export function commentFiltersToSearch(
  filters: ActiveFilter<CommentFilterFieldKey>[],
  currentSearch: string,
): string | null {
  const next = new URLSearchParams()
  for (const filter of filters) {
    if (filter.field === 'status' && filter.value !== 'all') {
      next.set('status', filter.value)
    } else if (filter.field === 'page' && filter.value) {
      next.set('pageKey', filter.value)
    } else if (filter.field === 'author' && filter.value) {
      next.set('userId', filter.value)
    } else if (filter.field === 'text' && filter.value) {
      try {
        const text = unsafeCast<{ value?: string; op?: string }>(JSON.parse(filter.value))
        if (text.value) {
          next.set('q', text.value)
          if (text.op) {
            next.set('match', text.op)
          }
        }
      } catch {}
    } else if (filter.field === 'date' && filter.value) {
      try {
        const range = unsafeCast<{ date?: string; op?: string }>(JSON.parse(filter.value))
        if (range.date) {
          next.set('date', range.date)
        }
        if (range.op) {
          next.set('dateOp', range.op)
        }
      } catch {}
    }
  }
  const serialized = next.toString()
  if (serialized === new URLSearchParams(currentSearch).toString()) {
    return null
  }
  return serialized ? `?${serialized}` : ''
}

export function buildCommentFilterCodec(
  t: I18nValue['t'],
): ListFilterCodec<CommentFilterFieldKey, CommentsFilterQuery> {
  const fields = buildCommentFilterFields(t)
  return {
    fields,
    toQuery: (filters) => filtersToQuery(filters, fields),
    url: {
      fromSearch: commentFiltersFromSearch,
      toSearch: commentFiltersToSearch,
    },
  }
}
