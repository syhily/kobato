import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button } from '@kobato/sdk/document/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kobato/sdk/document/ui/select'
import { useQuery } from '@tanstack/react-query'
import { PlusIcon, SearchIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'

import { AdminInfiniteListBody } from '@/ui/design/components/list/AdminInfiniteListBody'
import { AdminListPage } from '@/ui/design/components/list/AdminListPage'
import { ContentEntityRowsSkeleton } from '@/ui/design/components/list/ContentEntityRowsSkeleton'
import { useListPage } from '@/ui/design/lib/use-list-page'
import { buildPostFilterCodec } from '@/ui/posts/filter-fields'
import { PostRow } from '@/ui/posts/PostRow'

const SORT_OPTIONS = [
  { value: 'publishedAt-desc', labelId: 'admin.posts.sort.latestPublished' },
  { value: 'publishedAt-asc', labelId: 'admin.posts.sort.earliestPublished' },
  { value: 'updatedAt-desc', labelId: 'admin.posts.sort.latestUpdated' },
  { value: 'updatedAt-asc', labelId: 'admin.posts.sort.earliestUpdated' },
] as const

const PAGE_SIZE = 10

export function PostsView() {
  const { t } = useI18n()
  const { data: categoriesData } = useQuery(orpcQuery.admin.categories.list.queryOptions({ input: {} }))
  const { data: tagsData } = useQuery(orpcQuery.admin.tags.list.queryOptions({ input: { limit: 100 } }))
  const { data: usersData } = useQuery(
    orpcQuery.admin.users.list.queryOptions({ input: { limit: 100, hasPosts: true } }),
  )

  const codec = useMemo(
    () =>
      buildPostFilterCodec(
        {
          categories: categoriesData?.categories ?? [],
          tags: (tagsData?.tags ?? []).map((tag) => tag.name),
          authors: usersData?.users ?? [],
        },
        t,
      ),
    [categoriesData, tagsData, usersData, t],
  )

  const [sortBy, setSortBy] = useState<'publishedAt' | 'updatedAt'>('publishedAt')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')

  const { pills, headerFilters, list } = useListPage({
    codec,
    source: {
      namespace: orpcQuery.admin.posts.list,
      pageSize: PAGE_SIZE,
      buildInput: (offset, query) => ({ ...query, offset, limit: PAGE_SIZE, sortBy, sortOrder }),
      selectRows: (page) => page.posts,
      noun: 'admin.list.noun.posts',
    },
  })
  const { total } = list

  const sortValue = `${sortBy}-${sortOrder}`

  return (
    <>
      <AdminListPage>
        <AdminListPage.Header title={t('admin.posts.title')} meta={total} filters={headerFilters}>
          <Select
            items={SORT_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelId) }))}
            value={sortValue}
            onValueChange={(value) => {
              if (!value) {
                return
              }
              const dashIdx = value.indexOf('-')
              const rawSortBy = value.slice(0, dashIdx)
              const rawSortOrder = value.slice(dashIdx + 1)
              if (
                (rawSortBy === 'publishedAt' || rawSortBy === 'updatedAt') &&
                (rawSortOrder === 'asc' || rawSortOrder === 'desc')
              ) {
                setSortBy(rawSortBy)
                setSortOrder(rawSortOrder)
              }
            }}
          >
            <SelectTrigger size="sm" variant="outline">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {t(item.labelId)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button type="button" size="sm" render={<Link to="/editor/post/new" />}>
            <PlusIcon data-icon />
            {t('admin.posts.new')}
          </Button>
        </AdminListPage.Header>

        <AdminListPage.Body>
          <AdminInfiniteListBody
            list={list}
            noun="admin.list.noun.posts"
            skeleton={<ContentEntityRowsSkeleton rows={4} />}
            empty={{ icon: <SearchIcon />, title: t('admin.posts.empty') }}
            rowKey={(row) => row.id}
          >
            {(row) => (
              <PostRow
                post={row}
                onFilterCategory={(categoryId, categoryName) =>
                  pills.dispatch({ type: 'addFilter', field: 'category', value: categoryId, label: categoryName })
                }
              />
            )}
          </AdminInfiniteListBody>
        </AdminListPage.Body>
      </AdminListPage>
    </>
  )
}
