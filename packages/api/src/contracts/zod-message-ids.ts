import type { ErrorMessageParams } from '@kobato/api/contracts/primitives'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import z from 'zod'

export type ZodIssueParamValue = string | number | boolean | null

export type ZodIssueParams = Record<string, ZodIssueParamValue>

function isParamValue(value: unknown): value is ZodIssueParamValue {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || value === null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function addNumericBounds(issue: object, params: ZodIssueParams): void {
  if ('minimum' in issue && typeof issue.minimum === 'number' && Number.isFinite(issue.minimum)) {
    params.min = issue.minimum
  }
  if ('maximum' in issue && typeof issue.maximum === 'number' && Number.isFinite(issue.maximum)) {
    params.max = issue.maximum
  }
}

export function zodIssueParams(issue: unknown): ZodIssueParams | undefined {
  if (typeof issue !== 'object' || issue === null) {
    return undefined
  }
  const params: ZodIssueParams = {}
  addNumericBounds(issue, params)
  if ('params' in issue && isRecord(issue.params)) {
    for (const [key, value] of Object.entries(issue.params)) {
      if (isParamValue(value)) {
        params[key] = value
      }
    }
  }
  return Object.keys(params).length === 0 ? undefined : params
}

const ZOD_MESSAGE_KEYS = {
  required: 'validation.form.required',
  invalidType: 'validation.zod.invalidType',
  invalidLiteral: 'validation.zod.invalidLiteral',
  invalidOption: 'validation.zod.invalidOption',
  tooBig: 'validation.zod.tooBig',
  tooSmall: 'validation.zod.tooSmall',
  invalidFormat: 'validation.zod.invalidFormat',
  invalidPattern: 'validation.zod.invalidPattern',
  invalidString: 'validation.zod.invalidString',
  notMultipleOf: 'validation.zod.notMultipleOf',
  unrecognizedKeys: 'validation.zod.unrecognizedKeys',
  invalidKey: 'validation.zod.invalidKey',
  invalidElement: 'validation.zod.invalidElement',
  invalidDiscriminator: 'validation.zod.invalidDiscriminator',
  multipleMatches: 'validation.zod.multipleMatches',
  invalidInput: 'validation.form.invalidInput',
} as const satisfies Record<string, UiMessageId>

const ZOD_MESSAGE_ID_SET: ReadonlySet<string> = new Set(Object.values(ZOD_MESSAGE_KEYS))

export function isZodMessageId(message: string): boolean {
  return ZOD_MESSAGE_ID_SET.has(message)
}

const ZOD_HASH_FORMAT = /^(?:md5|sha1|sha256|sha384|sha512)_(?:hex|base64|base64url)$/

const ZOD_STRING_RULES: Record<string, { rule: string; field?: string }> = {
  starts_with: { rule: 'startsWith', field: 'prefix' },
  ends_with: { rule: 'endsWith', field: 'suffix' },
  includes: { rule: 'includes', field: 'includes' },
  lowercase: { rule: 'lowercase' },
  uppercase: { rule: 'uppercase' },
}

function primitiveText(value: unknown): string {
  if (typeof value === 'bigint') {
    return `${value.toString()}n`
  }
  return typeof value === 'string' ? JSON.stringify(value) : String(value)
}

function textOf(value: unknown): string {
  if (typeof value === 'string') {
    return value
  }
  return typeof value === 'number' || typeof value === 'bigint' ? value.toString() : ''
}

function scalarOf(value: unknown): string | number {
  return typeof value === 'number' ? value : textOf(value)
}

function receivedTypeOf(input: unknown): string {
  if (typeof input === 'number') {
    return Number.isNaN(input) ? 'nan' : 'number'
  }
  if (input === null) {
    return 'null'
  }
  if (Array.isArray(input)) {
    return 'array'
  }
  if (input instanceof Date) {
    return 'date'
  }
  if (input instanceof Map) {
    return 'map'
  }
  if (input instanceof Set) {
    return 'set'
  }
  if (input instanceof Promise) {
    return 'promise'
  }
  if (Object.prototype.toString.call(input) === '[object File]') {
    return 'file'
  }
  return typeof input
}

function recordParams(issue: z.core.$ZodRawIssue, params: ErrorMessageParams): void {
  const record = unsafeCast<Record<string, unknown>>(issue)
  const existing = isRecord(record.params) ? record.params : {}
  record.params = { ...existing, ...params }
}

interface ZodBoundIssue {
  readonly code: 'too_big' | 'too_small'
  readonly origin: string
  readonly maximum?: number | bigint
  readonly minimum?: number | bigint
  readonly inclusive?: boolean
  readonly exact?: boolean
}

function boundParams(issue: ZodBoundIssue): ErrorMessageParams {
  const upper = issue.code === 'too_big'
  const bound = upper ? issue.maximum : issue.minimum
  const category = typeof bound === 'number' ? bound : Number(bound)
  const digits = textOf(bound)
  const origin = issue.origin === 'int' || issue.origin === 'bigint' ? 'number' : issue.origin
  const kind = issue.exact === true ? 'exact' : issue.inclusive === false ? 'exclusive' : 'inclusive'
  return upper
    ? { origin, bound: kind, maximum: category, maximumDigits: digits }
    : { origin, bound: kind, minimum: category, minimumDigits: digits }
}

export function zodMessageIdErrorMap(issue: z.core.$ZodRawIssue): string {
  switch (issue.code) {
    case 'invalid_type': {
      const received =
        'received' in issue && typeof issue.received === 'string' ? issue.received : receivedTypeOf(issue.input)
      if (received === 'undefined' || received === 'null') {
        return ZOD_MESSAGE_KEYS.required
      }
      recordParams(issue, {
        expected: issue.expected,
        expectedName: issue.expected,
        received,
        receivedName: received,
      })
      return ZOD_MESSAGE_KEYS.invalidType
    }
    case 'invalid_value': {
      if (issue.values.length === 1) {
        recordParams(issue, { value: primitiveText(issue.values[0]) })
        return ZOD_MESSAGE_KEYS.invalidLiteral
      }
      recordParams(issue, { values: issue.values.map((value) => primitiveText(value)).join('|') })
      return ZOD_MESSAGE_KEYS.invalidOption
    }
    case 'too_big':
    case 'too_small':
      recordParams(issue, boundParams(issue))
      return issue.code === 'too_big' ? ZOD_MESSAGE_KEYS.tooBig : ZOD_MESSAGE_KEYS.tooSmall
    case 'invalid_format': {
      if (issue.format === 'regex') {
        recordParams(issue, { pattern: textOf(issue.pattern) })
        return ZOD_MESSAGE_KEYS.invalidPattern
      }
      const stringRule = ZOD_STRING_RULES[issue.format]
      if (stringRule !== undefined) {
        const params: ErrorMessageParams = { rule: stringRule.rule }
        if (stringRule.field !== undefined) {
          params.value = textOf(unsafeCast<Record<string, unknown>>(issue)[stringRule.field])
        }
        recordParams(issue, params)
        return ZOD_MESSAGE_KEYS.invalidString
      }
      const format = ZOD_HASH_FORMAT.test(issue.format) ? 'hash' : issue.format
      recordParams(issue, { format, formatName: issue.format })
      return ZOD_MESSAGE_KEYS.invalidFormat
    }
    case 'not_multiple_of':
      recordParams(issue, { divisor: scalarOf(issue.divisor) })
      return ZOD_MESSAGE_KEYS.notMultipleOf
    case 'unrecognized_keys':
      recordParams(issue, { count: issue.keys.length, keys: issue.keys.map((key) => primitiveText(key)).join(', ') })
      return ZOD_MESSAGE_KEYS.unrecognizedKeys
    case 'invalid_key':
      recordParams(issue, { origin: issue.origin, originName: issue.origin })
      return ZOD_MESSAGE_KEYS.invalidKey
    case 'invalid_element':
      recordParams(issue, { origin: issue.origin, originName: issue.origin })
      return ZOD_MESSAGE_KEYS.invalidElement
    case 'invalid_union': {
      const options = Array.isArray(issue.options) ? issue.options : []
      if (options.length > 0) {
        recordParams(issue, { options: options.map((option) => `'${String(option)}'`).join(' | ') })
        return ZOD_MESSAGE_KEYS.invalidDiscriminator
      }
      return issue.inclusive === false ? ZOD_MESSAGE_KEYS.multipleMatches : ZOD_MESSAGE_KEYS.invalidInput
    }
    case 'custom':
      return ZOD_MESSAGE_KEYS.invalidInput
    default:
      return ZOD_MESSAGE_KEYS.invalidInput
  }
}

export function installZodMessageIds(): void {
  z.config({ customError: zodMessageIdErrorMap })
}
