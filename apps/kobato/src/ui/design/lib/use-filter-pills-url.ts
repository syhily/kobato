import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'

import type { ActiveFilter } from '@/ui/design/components/filter-bar/filter-pills-reducer'
import type { FilterFieldSpec } from '@/ui/design/components/filter-bar/types'
import type { I18nValue } from '@/ui/design/lib/I18nProvider'

import { useI18n } from '@/ui/design/lib/I18nProvider'
import { useFilterPills } from '@/ui/design/lib/use-filter-pills'

export interface FilterUrlCodec<K extends string> {
  fromSearch(search: string, t: I18nValue['t']): ActiveFilter<K>[]
  toSearch(filters: ActiveFilter<K>[], currentSearch: string): string | null
}

export interface UseFilterPillsUrlOptions<K extends string> {
  fields: readonly FilterFieldSpec<K>[]
  codec: FilterUrlCodec<K>
}

export function useFilterPillsUrl<K extends string>({ fields, codec }: UseFilterPillsUrlOptions<K>) {
  const { t } = useI18n()
  const { search } = useLocation()
  const navigate = useNavigate()

  const [initialFilters] = useState(() => codec.fromSearch(search, t))
  const pills = useFilterPills({ fields, initial: initialFilters })

  const [lastSearch, setLastSearch] = useState(search)
  if (search !== lastSearch) {
    const before = codec.fromSearch(lastSearch, t)
    const after = codec.fromSearch(search, t)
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
    const nextSearch = codec.toSearch(pills.filters, search)
    if (nextSearch !== null && nextSearch !== search) {
      void navigate({ search: nextSearch }, { replace: true, preventScrollReset: true })
    }
  }, [pills.filters, search, navigate, codec])

  return pills
}
