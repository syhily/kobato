import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { I18nValue } from '@kobato/sdk/document/I18nProvider'

import { parseCommentEntity, serializeCommentEntity } from '@kobato/api/contracts/public/comments'

import type { ActiveFilter } from '@/ui/design/components/filter-bar/filter-pills-reducer'
import type { FilterOptionItem } from '@/ui/design/components/filter-bar/types'

import {
  DEFAULT_SINGLE_DATE_OPERATOR,
  isSingleDateFilterOperator,
  parseSingleDateFilter,
  singleDateFilterLabel,
} from '@/ui/design/components/filter-bar/date-filter'
import { parseTextFilter, textFilterLabel, isTextFilterOperator } from '@/ui/design/components/filter-bar/text-filter'

export type UrlFilterFieldDescriptor<K extends string> =
  | {
      kind: 'status'
      field: K
      param: string
      options: readonly { value: string; labelId: UiMessageId }[]
      unknownStatus: 'drop' | 'keep'
      allValue?: string
      aliases?: Readonly<Record<string, string>>
    }
  | {
      kind: 'value'
      field: K
      param: string
      entityRef?: boolean
      initialItems?: readonly FilterOptionItem[]
    }
  | {
      kind: 'text'
      field: K
      qParam: string
      matchParam?: string
      defaultOp: string
      trimRead: boolean
      trimWrite: boolean
    }
  | {
      kind: 'singleDate'
      field: K
      dateParam: string
      opParam: string
    }

export interface FilterUrlCodecSpec<K extends string> {
  descriptors: readonly UrlFilterFieldDescriptor<K>[]
  preserveUnrelated: boolean
  writeOrder: 'spec' | 'filters'
  equality: 'params-list' | 'serialized'
}

export interface FilterUrlCodec<K extends string> {
  fromSearch: (search: string, t: I18nValue['t']) => ActiveFilter<K>[]
  fromSearchParams: (params: URLSearchParams, t: I18nValue['t']) => ActiveFilter<K>[]
  toSearch: (filters: ActiveFilter<K>[], currentSearch: string) => string | null
}

function optionLabel<K extends string>(
  desc: Extract<UrlFilterFieldDescriptor<K>, { kind: 'status' }>,
  value: string,
  t: I18nValue['t'],
): string {
  const labelId = desc.options.find((option) => option.value === value)?.labelId
  return labelId !== undefined ? t(labelId) : value
}

function parseDescriptor<K extends string>(
  desc: UrlFilterFieldDescriptor<K>,
  params: URLSearchParams,
  t: I18nValue['t'],
): ActiveFilter<K>[] {
  if (desc.kind === 'status') {
    const raw = params.get(desc.param)
    if (raw === null || raw === '') {
      return []
    }
    const value = desc.aliases?.[raw] ?? raw
    if (value === (desc.allValue ?? 'all')) {
      return []
    }
    const known = desc.options.some((option) => option.value === value)
    if (!known && desc.unknownStatus === 'drop') {
      return []
    }
    return [{ field: desc.field, value, label: optionLabel(desc, value, t) }]
  }

  if (desc.kind === 'value') {
    const raw = params.get(desc.param)
    if (!raw) {
      return []
    }
    let value = raw
    if (desc.entityRef) {
      const entity = parseCommentEntity(raw)
      if (!entity) {
        return []
      }
      value = serializeCommentEntity(entity)
    }
    const matched = desc.initialItems?.find((item) => item.value === value)?.label
    return [{ field: desc.field, value, label: matched ?? value }]
  }

  if (desc.kind === 'text') {
    const raw = params.get(desc.qParam) ?? ''
    const q = desc.trimRead ? raw.trim() : raw
    if (!q) {
      return []
    }
    const rawOp = desc.matchParam !== undefined ? params.get(desc.matchParam) : null
    const op = desc.matchParam !== undefined && isTextFilterOperator(rawOp) ? rawOp : desc.defaultOp
    const value: { op: string; value: string } = { op, value: q }
    return [{ field: desc.field, value: JSON.stringify(value), label: textFilterLabel(value, t) }]
  }

  const date = params.get(desc.dateParam)
  if (!date) {
    return []
  }
  const dateOp = params.get(desc.opParam)
  const op = isSingleDateFilterOperator(dateOp) ? dateOp : DEFAULT_SINGLE_DATE_OPERATOR
  const value = { date, op }
  return [{ field: desc.field, value: JSON.stringify(value), label: singleDateFilterLabel(value, t) }]
}

function writeDescriptor<K extends string>(
  desc: UrlFilterFieldDescriptor<K>,
  filter: ActiveFilter<K>,
  params: URLSearchParams,
): void {
  if (desc.kind === 'status') {
    if (!filter.value || filter.value === (desc.allValue ?? 'all')) {
      params.delete(desc.param)
    } else {
      params.set(desc.param, filter.value)
    }
    return
  }

  if (desc.kind === 'value') {
    if (filter.value) {
      params.set(desc.param, filter.value)
    } else {
      params.delete(desc.param)
    }
    return
  }

  if (desc.kind === 'text') {
    const text = parseTextFilter(filter.value)
    if (desc.matchParam !== undefined) {
      if (text?.value) {
        params.set(desc.qParam, text.value)
        params.set(desc.matchParam, text.op)
      }
      return
    }
    const q = text?.value.trim() ?? ''
    if (q) {
      params.set(desc.qParam, q)
    } else {
      params.delete(desc.qParam)
    }
    return
  }

  const range = parseSingleDateFilter(filter.value)
  if (range) {
    params.set(desc.dateParam, range.date)
    params.set(desc.opParam, range.op)
  }
}

export function createFilterUrlCodec<K extends string>(spec: FilterUrlCodecSpec<K>): FilterUrlCodec<K> {
  const descriptorsByField = new Map<K, UrlFilterFieldDescriptor<K>>(spec.descriptors.map((desc) => [desc.field, desc]))

  function fromSearchParams(params: URLSearchParams, t: I18nValue['t']): ActiveFilter<K>[] {
    const out: ActiveFilter<K>[] = []
    for (const desc of spec.descriptors) {
      out.push(...parseDescriptor(desc, params, t))
    }
    return out
  }

  function toSearch(filters: ActiveFilter<K>[], currentSearch: string): string | null {
    if (spec.equality === 'params-list') {
      const params = new URLSearchParams(currentSearch)
      let changed = false
      for (const desc of spec.descriptors) {
        if (!('param' in desc)) {
          continue
        }
        const next = filters.find((filter) => filter.field === desc.field)?.value ?? null
        if (params.get(desc.param) !== next) {
          changed = true
          if (next === null) {
            params.delete(desc.param)
          } else {
            params.set(desc.param, next)
          }
        }
      }
      if (!changed) {
        return null
      }
      const serialized = params.toString()
      return serialized ? `?${serialized}` : ''
    }

    const next = spec.preserveUnrelated ? new URLSearchParams(currentSearch) : new URLSearchParams()
    if (spec.writeOrder === 'spec') {
      for (const desc of spec.descriptors) {
        const filter = filters.find((candidate) => candidate.field === desc.field)
        if (filter !== undefined) {
          writeDescriptor(desc, filter, next)
        } else if (
          desc.kind === 'status' ||
          desc.kind === 'value' ||
          (desc.kind === 'text' && desc.matchParam === undefined)
        ) {
          clearDescriptor(desc, next)
        }
      }
    } else {
      for (const filter of filters) {
        const desc = descriptorsByField.get(filter.field)
        if (desc !== undefined) {
          writeDescriptor(desc, filter, next)
        }
      }
    }

    const serialized = next.toString()
    if (serialized === new URLSearchParams(currentSearch).toString()) {
      return null
    }
    return serialized ? `?${serialized}` : ''
  }

  return {
    fromSearch: (search, t) => fromSearchParams(new URLSearchParams(search), t),
    fromSearchParams,
    toSearch,
  }
}

function clearDescriptor<K extends string>(desc: UrlFilterFieldDescriptor<K>, params: URLSearchParams): void {
  if (desc.kind === 'status' || desc.kind === 'value') {
    params.delete(desc.param)
  } else if (desc.kind === 'text') {
    params.delete(desc.qParam)
  }
}
