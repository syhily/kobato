import type { MyCommentsStatus } from '@kobato/api/contracts/account/comments'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { I18nValue } from '@kobato/sdk/document/I18nProvider'

import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { FileTextIcon, ListChecksIcon, SearchIcon } from 'lucide-react'
import z from 'zod'

import type { FilterFieldSpec, FilterOptionItem, FilterQueryPatch } from '@/ui/design/components/filter-bar/types'
import type { ListFilterCodec } from '@/ui/design/lib/use-list-page'

import { DEFAULT_TEXT_OPERATOR } from '@/ui/design/components/filter-bar/text-filter'
import { createFilterUrlCodec } from '@/ui/design/components/filter-bar/url-codec'
import { filtersToQueryRecord } from '@/ui/design/lib/use-filter-pills'

export type MyCommentFilterFieldKey = 'status' | 'page' | 'text'

export const myCommentsFilterQuerySchema = z.object({
  status: z.enum(['pending', 'deleteRequested', 'deleted']).optional(),
  q: z.string().trim().optional(),
  entity: z.string().trim().optional(),
})
export type MyCommentsFilterQuery = z.output<typeof myCommentsFilterQuerySchema>

export const MY_STATUS_OPTIONS: readonly { value: Exclude<MyCommentsStatus, 'all'>; labelId: UiMessageId }[] = [
  { value: 'pending', labelId: 'admin.my.filter.status.pending' },
  { value: 'deleteRequested', labelId: 'admin.my.filter.status.deleteRequested' },
  { value: 'deleted', labelId: 'admin.my.filter.status.deleted' },
]

export const MY_TEXT_FILTER_OPERATORS: readonly { value: string; labelId: UiMessageId }[] = [
  { value: 'contains', labelId: 'admin.my.filter.contains' },
] as const

function myStatusQueryPatch(value: string): FilterQueryPatch {
  return MY_STATUS_OPTIONS.some((option) => option.value === value) ? { status: value } : {}
}

function myTextQueryPatch(parsed: { op: string; value: string }): FilterQueryPatch {
  const q = parsed.value.trim()
  return q ? { q } : {}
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
      toQuery: myStatusQueryPatch,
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
      select: (data: { entities: { value: string; label: string }[] }) =>
        data.entities.map((e) => ({ value: e.value, label: e.label })),
      initialItems: entityOptions,
      placeholder: t('admin.my.filter.allPages'),
      inputPlaceholder: t('admin.my.filter.searchPages'),
      emptyMessage: t('admin.my.filter.noPages'),
      toQuery: (value) => (value ? { entity: value } : {}),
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
      toQuery: myTextQueryPatch,
    },
  ]
}

export function buildMyCommentFilterCodec(
  entityOptions: readonly FilterOptionItem[],
  t: I18nValue['t'],
): ListFilterCodec<MyCommentFilterFieldKey, MyCommentsFilterQuery> {
  const fields = buildMyCommentFilterFields(entityOptions, t)
  const codec = createFilterUrlCodec<MyCommentFilterFieldKey>({
    preserveUnrelated: true,
    writeOrder: 'spec',
    equality: 'serialized',
    descriptors: [
      {
        kind: 'status',
        field: 'status',
        param: 'status',
        options: MY_STATUS_OPTIONS,
        unknownStatus: 'drop',
      },
      { kind: 'value', field: 'page', param: 'entity', entityRef: true, initialItems: entityOptions },
      {
        kind: 'text',
        field: 'text',
        qParam: 'q',
        defaultOp: DEFAULT_TEXT_OPERATOR,
        trimRead: true,
        trimWrite: true,
      },
    ],
  })
  return {
    fields,
    toQuery: (filters) => myCommentsFilterQuerySchema.parse(filtersToQueryRecord(filters, fields)),
    url: {
      fromSearch: codec.fromSearch,
      toSearch: codec.toSearch,
    },
  }
}
