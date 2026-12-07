import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { I18nValue } from '@kobato/sdk/document/I18nProvider'
import type { ReactNode } from 'react'

import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'

import type { ActiveFilter } from '@/ui/design/components/filter-bar/filter-pills-reducer'
import type { FilterFieldSpec } from '@/ui/design/components/filter-bar/types'
import type { AdminInfiniteListSource, AdminListPageShape } from '@/ui/design/lib/use-admin-infinite-list'

import { FilterPillBar } from '@/ui/design/components/filter-bar/FilterPillBar'
import { useAdminInfiniteList } from '@/ui/design/lib/use-admin-infinite-list'
import { useFilterPills } from '@/ui/design/lib/use-filter-pills'

export interface ListFilterUrlCodec<K extends string> {
  fromSearch(search: string, t: I18nValue['t'], fields: readonly FilterFieldSpec<K>[]): ActiveFilter<K>[]
  toSearch(filters: ActiveFilter<K>[], currentSearch: string): string | null
}

export interface ListFilterCodec<K extends string, Q extends object> {
  toQuery(filters: ActiveFilter<K>[], fields: readonly FilterFieldSpec<K>[]): Q
  url?: ListFilterUrlCodec<K>
}

export interface ListPageSource<Q extends object, TInput, TPage extends AdminListPageShape, TRow> {
  namespace: AdminInfiniteListSource<TInput, TPage>
  pageSize: number
  buildInput: (offset: number, query: Q) => TInput
  selectRows: (page: TPage) => TRow[]
  noun?: UiMessageId
}

export interface ListPageHeaderFilters {
  readonly bar: ReactNode
  readonly expanded: boolean
}

interface UseListPageOptions<K extends string, Q extends object, TInput, TPage extends AdminListPageShape, TRow> {
  fields: readonly FilterFieldSpec<K>[]
  codec: ListFilterCodec<K, Q>
  source: ListPageSource<Q, TInput, TPage, TRow>
}

interface UseListPageFiltersOptions<K extends string, Q extends object> {
  fields: readonly FilterFieldSpec<K>[]
  codec: ListFilterCodec<K, Q>
}

export interface ListPageFilters<K extends string, Q extends object> {
  pills: ReturnType<typeof useFilterPills<K>>
  query: Q
  headerFilters: ListPageHeaderFilters
}

interface ListPageResult<K extends string, Q extends object, TInput, TPage extends AdminListPageShape, TRow> {
  pills: ReturnType<typeof useFilterPills<K>>
  query: Q
  headerFilters: ListPageHeaderFilters
  list: ReturnType<typeof useAdminInfiniteList<TInput, TPage, TRow>>
}

export function useListPageFilters<K extends string, Q extends object>({
  fields,
  codec,
}: UseListPageFiltersOptions<K, Q>): ListPageFilters<K, Q> {
  const pills = useListPills({ fields, url: codec.url })
  const query = useMemo(() => codec.toQuery(pills.filters, fields), [codec, fields, pills.filters])
  const headerFilters = useMemo<ListPageHeaderFilters>(
    () => ({ bar: <FilterPillBar {...pills.bar} />, expanded: pills.hasFilters }),
    [pills.bar, pills.hasFilters],
  )
  return { pills, query, headerFilters }
}

export function useListPage<K extends string, Q extends object, TInput, TPage extends AdminListPageShape, TRow>({
  fields,
  codec,
  source,
}: UseListPageOptions<K, Q, TInput, TPage, TRow>): ListPageResult<K, Q, TInput, TPage, TRow> {
  const filters = useListPageFilters({ fields, codec })
  const list = useAdminInfiniteList({
    namespace: source.namespace,
    pageSize: source.pageSize,
    buildInput: (offset) => source.buildInput(offset, filters.query),
    selectRows: source.selectRows,
    noun: source.noun,
  })
  return { ...filters, list }
}

function useListPills<K extends string>({
  fields,
  url,
}: {
  fields: readonly FilterFieldSpec<K>[]
  url: ListFilterUrlCodec<K> | undefined
}): ReturnType<typeof useFilterPills<K>> {
  const { t } = useI18n()
  const { search } = useLocation()
  const navigate = useNavigate()

  const [initialFilters] = useState(() => (url ? url.fromSearch(search, t, fields) : []))
  const pills = useFilterPills({ fields, initial: initialFilters })

  const [lastSearch, setLastSearch] = useState(search)
  if (url && search !== lastSearch) {
    const before = url.fromSearch(lastSearch, t, fields)
    const after = url.fromSearch(search, t, fields)
    for (const filter of after) {
      const current = pills.filters.find((candidate) => candidate.field === filter.field)
      if (!current || current.value !== filter.value) {
        pills.dispatch({ type: 'addFilter', field: filter.field, value: filter.value, label: filter.label })
      }
    }
    for (const filter of before) {
      const kept = after.find((candidate) => candidate.field === filter.field)
      if (!kept && pills.filters.some((candidate) => candidate.field === filter.field)) {
        pills.dispatch({ type: 'removeFilter', field: filter.field })
      }
    }
    setLastSearch(search)
  }

  useEffect(() => {
    if (!url) {
      return
    }
    const nextSearch = url.toSearch(pills.filters, search)
    if (nextSearch !== null && nextSearch !== search) {
      void navigate({ search: nextSearch }, { replace: true, preventScrollReset: true })
    }
  }, [url, pills.filters, search, navigate])

  return pills
}
