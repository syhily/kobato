import type { I18nValue } from '@kobato/sdk/document/I18nProvider'

import { isRecord } from '@kobato/api/floor/utils/type-guards'

export interface TextFilterOperatorOption {
  value: string
  label: string
}

export interface TextFilterValue<T extends string = string> {
  op: T
  value: string
}

function isOperator<T extends string>(value: string, operators: readonly { value: T }[]): value is T {
  return operators.some((operator) => operator.value === value)
}

export function parseTextFilterValue<T extends string>(
  raw: string | undefined,
  operators: readonly { value: T }[],
): TextFilterValue<T> | null {
  if (!raw) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) {
      return null
    }
    const { op, value } = parsed
    if (typeof op !== 'string' || typeof value !== 'string') {
      return null
    }
    if (!isOperator(op, operators)) {
      return null
    }
    return { op, value }
  } catch {
    return null
  }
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
