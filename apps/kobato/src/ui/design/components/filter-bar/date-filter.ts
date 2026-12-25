import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { I18nValue } from '@kobato/sdk/document/I18nProvider'

import { optionalVerbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export interface DateFilterValue {
  from: string
  to: string
}

const dateRangeJsonSchema = z.looseObject({ from: optionalVerbatimStringSchema, to: optionalVerbatimStringSchema })
const singleDateJsonSchema = z.looseObject({ date: optionalVerbatimStringSchema, op: optionalVerbatimStringSchema })

function parseJsonOrNull(raw: string): unknown {
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed
  } catch {
    return null
  }
}

export function parseDateFilter(value: string | undefined): DateFilterValue | null {
  if (!value) {
    return null
  }
  const result = dateRangeJsonSchema.safeParse(parseJsonOrNull(value))
  if (!result.success) {
    return null
  }
  const from = result.data.from ?? ''
  const to = result.data.to ?? ''
  return from || to ? { from, to } : null
}

export function dateFilterLabel(value: DateFilterValue, t: I18nValue['t']): string {
  if (value.from && value.to) {
    return `${value.from} ~ ${value.to}`
  }
  if (value.from) {
    return t('admin.filter.date.from', { from: value.from })
  }
  if (value.to) {
    return t('admin.filter.date.to', { to: value.to })
  }
  return t('admin.filter.date.label')
}

export type SingleDateFilterOperator = 'is-less' | 'is-or-less' | 'is-greater' | 'is-or-greater'

export const SINGLE_DATE_FILTER_OPERATORS: readonly { value: SingleDateFilterOperator }[] = [
  { value: 'is-less' },
  { value: 'is-or-less' },
  { value: 'is-greater' },
  { value: 'is-or-greater' },
] as const

export const SINGLE_DATE_FILTER_OPERATOR_LABEL_IDS: Record<SingleDateFilterOperator, UiMessageId> = {
  'is-less': 'admin.filter.date.op.isLess',
  'is-or-less': 'admin.filter.date.op.isOrLess',
  'is-greater': 'admin.filter.date.op.isGreater',
  'is-or-greater': 'admin.filter.date.op.isOrGreater',
}

export const DEFAULT_SINGLE_DATE_OPERATOR: SingleDateFilterOperator = 'is-or-less'

export function isSingleDateFilterOperator(value: unknown): value is SingleDateFilterOperator {
  return value === 'is-less' || value === 'is-or-less' || value === 'is-greater' || value === 'is-or-greater'
}

export interface SingleDateFilterValue {
  date: string
  op: SingleDateFilterOperator
}

export function parseSingleDateFilter(value: string | undefined): SingleDateFilterValue | null {
  if (!value) {
    return null
  }
  const result = singleDateJsonSchema.safeParse(parseJsonOrNull(value))
  if (!result.success) {
    return null
  }
  const { date, op } = result.data
  return date && isSingleDateFilterOperator(op) ? { date, op } : null
}

export function singleDateFilterLabel(value: SingleDateFilterValue, t: I18nValue['t']): string {
  return t('admin.filter.date.value', { op: t(SINGLE_DATE_FILTER_OPERATOR_LABEL_IDS[value.op]), date: value.date })
}

export function resolveSingleDateFilterBounds(value: SingleDateFilterValue | null): {
  after: string | undefined
  before: string | undefined
} {
  if (!value) {
    return { after: undefined, before: undefined }
  }
  const start = new Date(value.date)
  if (Number.isNaN(start.getTime())) {
    return { after: undefined, before: undefined }
  }
  start.setHours(0, 0, 0, 0)
  const end = new Date(value.date)
  end.setHours(23, 59, 59, 999)
  const startIso = start.toISOString()
  const endIso = end.toISOString()
  switch (value.op) {
    case 'is-less':
      return { after: undefined, before: startIso }
    case 'is-or-less':
      return { after: undefined, before: endIso }
    case 'is-greater':
      return { after: endIso, before: undefined }
    case 'is-or-greater':
      return { after: startIso, before: undefined }
  }
}
