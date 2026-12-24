import { isMemberOf, isRecord } from '@kobato/api/floor/utils/type-guards'
import { randomUUID } from 'node:crypto'

export function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

export function stringOrEmpty(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' ? value : null
}

export function booleanOrNull(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null
}

export function booleanOrFalse(value: unknown): boolean {
  return value === true
}

export function dateOrUndefined(value: unknown): Date | undefined {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value
  }
  if (typeof value !== 'number' && typeof value !== 'string') {
    return undefined
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date
}

export function recordOrUndefined(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined
}

export function idOrUndefined(value: unknown): number | string | null | undefined {
  if (value === null) {
    return null
  }
  return typeof value === 'number' || typeof value === 'string' ? value : undefined
}

export function stringOrUndefined(value: unknown): string | null | undefined {
  return value === null ? null : typeof value === 'string' ? value : undefined
}

export function oneOfOrNull<const Values extends readonly string[]>(
  values: Values,
  value: unknown,
): Values[number] | null {
  return isMemberOf(values, value) ? value : null
}

export function nonEmptyStringOrUuid(value: unknown): string {
  return typeof value === 'string' && value !== '' ? value : randomUUID()
}
