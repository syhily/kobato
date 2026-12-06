import type { MyCommentsStatus } from '@kobato/api/contracts/account/comments'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { parseCommentEntity, serializeCommentEntity } from '@kobato/api/contracts/public/comments'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { FileTextIcon, ListChecksIcon, SearchIcon } from 'lucide-react'

import type { ActiveFilter } from '@/ui/design/components/filter-bar/filter-pills-reducer'
import type { FilterFieldSpec, FilterOptionItem } from '@/ui/design/components/filter-bar/types'
import type { I18nValue } from '@/ui/design/lib/I18nProvider'
import type { FilterUrlCodec } from '@/ui/design/lib/use-filter-pills-url'

import {
  DEFAULT_TEXT_OPERATOR,
  parseTextFilter,
  textFilterLabel,
  type TextFilterValue,
} from '@/ui/comments/filter-fields'

export type MyCommentFilterFieldKey = 'status' | 'page' | 'text'

export const MY_STATUS_OPTIONS: readonly { value: Exclude<MyCommentsStatus, 'all'>; labelId: UiMessageId }[] = [
  { value: 'pending', labelId: 'admin.my.filter.status.pending' },
  { value: 'deleteRequested', labelId: 'admin.my.filter.status.deleteRequested' },
  { value: 'deleted', labelId: 'admin.my.filter.status.deleted' },
]

export const MY_TEXT_FILTER_OPERATORS: readonly { value: string; labelId: UiMessageId }[] = [
  { value: 'contains', labelId: 'admin.my.filter.contains' },
] as const

interface SearchMineEntitiesData {
  entities: { value: string; label: string }[]
}

export function buildMyCommentFilterFields(
  entityOptions: readonly FilterOptionItem[],
  t: I18nValue['t'],
): FilterFieldSpec<MyCommentFilterFieldKey>[] {
  return [
    {
      key: 'status',
      label: t('admin.my.filter.status'),
      icon: ListChecksIcon,
      kind: 'options',
      options: MY_STATUS_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelId) })),
      toQuery: () => ({}),
    },
    {
      key: 'page',
      label: t('admin.my.filter.page'),
      icon: FileTextIcon,
      kind: 'search',
      queryOptions: (query) =>
        orpcQuery.account.comments.searchMineEntities.queryOptions({
          input: query ? { q: query } : {},
          enabled: query !== '',
        }),
      select: (data: SearchMineEntitiesData) => data.entities.map((e) => ({ value: e.value, label: e.label })),
      initialItems: entityOptions,
      placeholder: t('admin.my.filter.allPages'),
      inputPlaceholder: t('admin.my.filter.searchPages'),
      emptyMessage: t('admin.my.filter.noPages'),
      toQuery: () => ({}),
    },
    {
      key: 'text',
      label: t('admin.my.filter.text'),
      icon: SearchIcon,
      kind: 'text',
      inputAria: t('admin.my.filter.searchTextAria'),
      inputPlaceholder: t('admin.my.filter.searchTextPlaceholder'),
      operators: MY_TEXT_FILTER_OPERATORS.map((operator) => ({
        value: operator.value,
        label: t(operator.labelId),
      })),
      toQuery: () => ({}),
    },
  ]
}

export function buildMyCommentFilterUrlCodec({
  entityOptions,
}: {
  entityOptions: readonly FilterOptionItem[]
}): FilterUrlCodec<MyCommentFilterFieldKey> {
  const fromSearch = (search: string, t: I18nValue['t']): ActiveFilter<MyCommentFilterFieldKey>[] => {
    const params = new URLSearchParams(search)
    const filters: ActiveFilter<MyCommentFilterFieldKey>[] = []
    const status = params.get('status')
    const statusOption = status !== null ? MY_STATUS_OPTIONS.find((option) => option.value === status) : undefined
    if (status !== null && statusOption) {
      filters.push({ field: 'status', value: status, label: t(statusOption.labelId) })
    }
    const entity = parseCommentEntity(params.get('entity'))
    if (entity) {
      const value = serializeCommentEntity(entity)
      const match = entityOptions.find((option) => option.value === value)
      filters.push({ field: 'page', value, label: match?.label ?? value })
    }
    const q = (params.get('q') ?? '').trim()
    if (q) {
      const value: TextFilterValue = { op: DEFAULT_TEXT_OPERATOR, value: q }
      filters.push({ field: 'text', value: JSON.stringify(value), label: textFilterLabel(value, t) })
    }
    return filters
  }

  const toSearch = (filters: ActiveFilter<MyCommentFilterFieldKey>[], currentSearch: string): string | null => {
    const next = new URLSearchParams(currentSearch)
    const status = filters.find((filter) => filter.field === 'status')
    if (status && status.value !== 'all') {
      next.set('status', status.value)
    } else {
      next.delete('status')
    }
    const page = filters.find((filter) => filter.field === 'page')
    if (page?.value) {
      next.set('entity', page.value)
    } else {
      next.delete('entity')
    }
    const text = filters.find((filter) => filter.field === 'text')
    const q = text ? (parseTextFilter(text.value)?.value.trim() ?? '') : ''
    if (q) {
      next.set('q', q)
    } else {
      next.delete('q')
    }
    const serialized = next.toString()
    if (serialized === new URLSearchParams(currentSearch).toString()) {
      return null
    }
    return serialized ? `?${serialized}` : ''
  }

  return { fromSearch, toSearch }
}
