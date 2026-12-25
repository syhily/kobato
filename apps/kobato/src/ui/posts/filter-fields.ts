import type { I18nValue } from '@kobato/sdk/document/I18nProvider'

import { FolderIcon, ListChecksIcon, TagsIcon, UserIcon } from 'lucide-react'
import z from 'zod'

import type { FilterFieldSpec } from '@/ui/design/components/filter-bar/types'
import type { ListFilterCodec } from '@/ui/design/lib/use-list-page'

import {
  deriveStatusQueryFields,
  POST_STATUS_OPTIONS,
  POST_STATUS_QUERY_MAP,
} from '@/ui/design/components/filter-bar/status-fields'
import { createFilterUrlCodec } from '@/ui/design/components/filter-bar/url-codec'
import { filtersToQueryRecord } from '@/ui/design/lib/use-filter-pills'

export type PostFilterFieldKey = 'status' | 'category' | 'tag' | 'author'

export type PostStatusFilter = 'all' | 'published' | 'draft' | 'unlisted' | 'deleted'

export const postsFilterQuerySchema = z.object({
  deletedStatus: z.enum(['all', 'deleted', 'normal']).optional(),
  published: z.boolean().optional(),
  visible: z.boolean().optional(),
  categoryId: z.string().trim().optional(),
  tag: z.string().trim().optional(),
  authorId: z.string().trim().optional(),
})
export type PostsFilterQuery = z.output<typeof postsFilterQuerySchema>

export interface PostFilterFieldSources {
  categories: readonly { id: string; name: string }[]
  tags: readonly string[]
  authors: readonly { id: string; name: string }[]
}

export function buildPostFilterFields(
  { categories, tags, authors }: PostFilterFieldSources,
  t: I18nValue['t'],
): FilterFieldSpec<PostFilterFieldKey>[] {
  return [
    {
      key: 'status',
      label: t('admin.posts.filter.status'),
      icon: ListChecksIcon,
      kind: 'options',
      options: POST_STATUS_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelId) })),
      toQuery: (value) => deriveStatusQueryFields(value, POST_STATUS_QUERY_MAP),
    },
    {
      key: 'category',
      label: t('admin.posts.filter.category'),
      icon: FolderIcon,
      kind: 'options',
      options: categories.map((c) => ({ value: c.id, label: c.name })),
      toQuery: (value) => ({ categoryId: value }),
    },
    {
      key: 'tag',
      label: t('admin.posts.filter.tag'),
      icon: TagsIcon,
      kind: 'options',
      options: tags.map((name) => ({ value: name, label: name })),
      searchable: true,
      searchPlaceholder: t('admin.posts.filter.searchTags'),
      searchEmptyMessage: t('admin.posts.filter.noTags'),
      toQuery: (value) => ({ tag: value }),
    },
    {
      key: 'author',
      label: t('admin.posts.filter.author'),
      icon: UserIcon,
      kind: 'options',
      options: authors.map((u) => ({ value: u.id, label: u.name })),
      toQuery: (value) => ({ authorId: value }),
    },
  ]
}

const postUrlCodec = createFilterUrlCodec<PostFilterFieldKey>({
  preserveUnrelated: true,
  writeOrder: 'spec',
  equality: 'params-list',
  descriptors: [
    {
      kind: 'status',
      field: 'status',
      param: 'status',
      options: POST_STATUS_OPTIONS,
      unknownStatus: 'drop',
      aliases: { hidden: 'unlisted' },
    },
    { kind: 'value', field: 'category', param: 'category' },
    { kind: 'value', field: 'tag', param: 'tag' },
  ],
})

export const { fromSearch: postFiltersFromSearch, toSearch: postFiltersToSearch } = postUrlCodec

export function buildPostFilterCodec(
  sources: PostFilterFieldSources,
  t: I18nValue['t'],
): ListFilterCodec<PostFilterFieldKey, PostsFilterQuery> {
  const fields = buildPostFilterFields(sources, t)
  return {
    fields,
    toQuery: (filters) => postsFilterQuerySchema.parse(filtersToQueryRecord(filters, fields)),
    url: { fromSearch: postFiltersFromSearch, toSearch: postFiltersToSearch },
  }
}
