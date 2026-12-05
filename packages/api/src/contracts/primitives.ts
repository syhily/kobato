import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { uiMessageIdSchema } from '@kobato/api/floor/i18n/ui-message-id'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const idString = z.string().trim().regex(/^\d+$/, 'validation.form.numericId')
export const nullableIdString = idString.nullable()
export const optionalIdString = idString.optional()
export const isoDateTime = z.iso.datetime()
export const nullableIsoDateTime = isoDateTime.nullable()
export const nullishIsoDateTime = isoDateTime.nullish()

export const safeBoolean = z
  .union([z.literal('true'), z.literal('false'), z.boolean()])
  .transform((v) => (v === 'true' ? true : v === 'false' ? false : v))
export const optionalSafeBoolean = safeBoolean.optional()

export const successDto = z.object({ success: z.boolean() })
export type SuccessOutput = z.output<typeof successDto>

export const resourceRepresentationSchema = z.object({
  contentType: z.string().trim(),
  cacheControl: z.string().trim(),
  contentLanguage: z.string().trim().nullable(),
  vary: z.string().trim().optional(),
})
export type ResourceRepresentation = z.output<typeof resourceRepresentationSchema>

export const resourceOkSchema = resourceRepresentationSchema.extend({
  kind: z.literal('ok'),
  body: verbatimStringSchema,
  etag: z.string().trim(),
})
export type ResourceOk = z.output<typeof resourceOkSchema>

export const resourceNotModifiedSchema = resourceRepresentationSchema.extend({
  kind: z.literal('not-modified'),
  etag: z.string().trim(),
})
export type ResourceNotModified = z.output<typeof resourceNotModifiedSchema>

export const resourceBinaryOkSchema = resourceRepresentationSchema.extend({
  kind: z.literal('ok'),
  // oxlint-disable-next-line zod/no-dynamic-schema-value -- Blob is a platform global, not an import
  body: z.instanceof(Blob),
  etag: z.string().trim().optional(),
})
export type ResourceBinaryOk = z.output<typeof resourceBinaryOkSchema>

export const resourceRedirectSchema = z.object({
  kind: z.literal('redirect'),
  location: z.string().trim(),
  cacheControl: z.string().trim().nullable(),
})
export type ResourceRedirect = z.output<typeof resourceRedirectSchema>

export const rangeNotSatisfiableSchema = resourceRepresentationSchema.extend({
  kind: z.literal('range-not-satisfiable'),
  etag: z.string().trim(),
  contentRange: z.string().trim(),
})
export type RangeNotSatisfiable = z.output<typeof rangeNotSatisfiableSchema>

export const streamOutputSchema = z.custom<ReadableStream<Uint8Array>>(
  (value) => value instanceof ReadableStream,
  'expected a readable stream',
)
export type StreamOutput = z.output<typeof streamOutputSchema>

export const mediaResourceOutputSchema = z.union([
  resourceNotModifiedSchema,
  resourceRedirectSchema,
  rangeNotSatisfiableSchema,
  streamOutputSchema,
])
export type MediaResourceOutput = z.output<typeof mediaResourceOutputSchema>

export const resourceOutputSchema = z.union([resourceNotModifiedSchema, resourceOkSchema])
export type ResourceOutput = z.output<typeof resourceOutputSchema>

export const okDto = z.object({ ok: z.literal(true) })
export type OkOutput = z.output<typeof okDto>

export const voidOutput = z.void()

export const fileSchema = z
  // oxlint-disable-next-line zod/no-dynamic-schema-value -- Blob is a platform global, not an import
  .instanceof(Blob)
  .refine((value): value is File => 'name' in value && typeof value.name === 'string', 'expected a file')
export type FileWire = z.output<typeof fileSchema>

export const binaryOutput = z.custom<ReadableStream<Uint8Array> | Blob>(
  (value) => value instanceof ReadableStream || value instanceof Blob,
  'expected a readable stream or blob',
)
export type BinaryOutput = z.output<typeof binaryOutput>

export const HONEYPOT_MAX_LENGTH = 240
export const HONEYPOT_INVALID_MESSAGE = 'validation.form.invalidInput' satisfies UiMessageId

export type ErrorMessageParams = Record<string, string | number | boolean | null>

export interface ErrorMessageDescriptor {
  messageKey: UiMessageId
  params?: ErrorMessageParams
  fallbackMessage: string
}

export const errorMessageDescriptorSchema: z.ZodType<ErrorMessageDescriptor> = z.object({
  messageKey: uiMessageIdSchema,
  params: z.record(z.string(), z.union([verbatimStringSchema, z.number(), z.boolean(), z.null()])).optional(),
  fallbackMessage: verbatimStringSchema,
})
export const optionalErrorMessageDescriptorSchema = errorMessageDescriptorSchema.optional()
export const nullableErrorMessageDescriptorSchema = errorMessageDescriptorSchema.nullable()

export interface ErrorIssueWire extends ErrorMessageDescriptor {
  message: string
  code?: string
  path?: string[]
}

export interface ApiErrorData {
  descriptor: ErrorMessageDescriptor
  issues?: ErrorIssueWire[]
}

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

export function splitMergePatch<T extends { id: string }>(
  input: T,
): { id: string; patch: { [K in keyof Omit<T, 'id'>]?: Exclude<Omit<T, 'id'>[K], undefined> } } {
  const { id, ...rest } = input
  const patch: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(rest)) {
    if (value !== undefined) {
      patch[key] = value
    }
  }
  return { id, patch: unsafeCast(patch) }
}
