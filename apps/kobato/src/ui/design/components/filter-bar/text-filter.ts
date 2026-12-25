import type { CommentTextMatch } from '@kobato/api/contracts/admin/comments'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { I18nValue } from '@kobato/sdk/document/I18nProvider'

import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export interface TextFilterOperatorOption {
  value: string
  label: string
}

export interface TextFilterValue<T extends string = string> {
  op: T
  value: string
}

export type CommentTextFilterOperator = CommentTextMatch
export type TextFilterOperator = CommentTextFilterOperator

export const TEXT_FILTER_OPERATORS = [
  { value: 'contains', labelId: 'admin.comments.filter.contains' },
  { value: 'does-not-contain', labelId: 'admin.comments.filter.doesNotContain' },
] as const satisfies readonly { value: CommentTextMatch; labelId: UiMessageId }[]

export const DEFAULT_TEXT_OPERATOR: TextFilterOperator = 'contains'

export function isTextFilterOperator(value: unknown): value is TextFilterOperator {
  return TEXT_FILTER_OPERATORS.some((operator) => operator.value === value)
}

const textFilterJsonSchema = z.object({ op: verbatimStringSchema, value: verbatimStringSchema })

function isOperator<T extends string>(value: string, operators: readonly { value: T }[]): value is T {
  return operators.some((operator) => operator.value === value)
}

function parseJsonOrNull(raw: string): unknown {
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed
  } catch {
    return null
  }
}

export function parseTextFilterValue<T extends string>(
  raw: string | undefined,
  operators: readonly { value: T }[],
): TextFilterValue<T> | null {
  if (!raw) {
    return null
  }
  const result = textFilterJsonSchema.safeParse(parseJsonOrNull(raw))
  if (!result.success) {
    return null
  }
  const { op, value } = result.data
  return isOperator(op, operators) ? { op, value } : null
}

export function parseTextFilter(value: string | undefined): TextFilterValue<TextFilterOperator> | null {
  return parseTextFilterValue(value, TEXT_FILTER_OPERATORS)
}

export function textFilterValueLabel(
  v: TextFilterValue,
  operators: readonly TextFilterOperatorOption[],
  t: I18nValue['t'],
): string {
  const opLabel = operators.find((o) => o.value === v.op)?.label ?? ''
  const trimmed = v.value.trim()
  const excerpt = trimmed.length > 8 ? `${trimmed.slice(0, 8)}…` : trimmed
  return excerpt ? t('admin.filter.text.value', { op: opLabel, value: excerpt }) : opLabel
}

export function textFilterLabel(v: TextFilterValue, t: I18nValue['t']): string {
  return textFilterValueLabel(
    v,
    TEXT_FILTER_OPERATORS.map((operator) => ({ value: operator.value, label: t(operator.labelId) })),
    t,
  )
}
