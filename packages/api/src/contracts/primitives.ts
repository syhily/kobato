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

export interface ZodIssueMessage {
  messageKey: UiMessageId
  params?: ErrorMessageParams
}

const ZOD_MESSAGE_KEYS = {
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
  invalidInput: 'validation.form.invalidInput',
} as const satisfies Record<string, UiMessageId>

const ZOD_DEFAULT_MESSAGE = z.locales.en().localeError
const ZOD_INVALID_TYPE_MESSAGE = /^Invalid input: expected (.+), received (.+)$/
const ZOD_STRING_RULES: Record<string, { rule: string; field: string }> = {
  starts_with: { rule: 'startsWith', field: 'prefix' },
  ends_with: { rule: 'endsWith', field: 'suffix' },
  includes: { rule: 'includes', field: 'includes' },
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

function scalarText(value: unknown): string | number {
  return typeof value === 'number' ? value : textOf(value)
}

function isZodDefaultMessage(issue: Record<string, unknown>, message: string): boolean {
  if (issue.code === 'invalid_type') {
    const match = ZOD_INVALID_TYPE_MESSAGE.exec(message)
    return match !== null && match[1] === textOf(issue.expected)
  }
  try {
    return ZOD_DEFAULT_MESSAGE(unsafeCast<z.core.$ZodRawIssue>(issue)) === message
  } catch {
    return false
  }
}

function boundOf(issue: Record<string, unknown>): string {
  if (issue.exact === true) {
    return 'exact'
  }
  return issue.inclusive === true ? 'inclusive' : 'exclusive'
}

function originOf(issue: Record<string, unknown>): string {
  return typeof issue.origin === 'string' ? issue.origin : ''
}

function boundParams(issue: Record<string, unknown>, name: 'maximum' | 'minimum'): ErrorMessageParams {
  const bound = issue[name]
  const category = typeof bound === 'number' ? bound : Number(bound)
  const digits = textOf(bound)
  if (name === 'maximum') {
    return { origin: originOf(issue), bound: boundOf(issue), maximum: category, maximumDigits: digits }
  }
  return { origin: originOf(issue), bound: boundOf(issue), minimum: category, minimumDigits: digits }
}

function deriveZodMessage(issue: Record<string, unknown>, message: string): ZodIssueMessage {
  switch (issue.code) {
    case 'invalid_type': {
      const match = ZOD_INVALID_TYPE_MESSAGE.exec(message)
      const received = match?.[2] ?? ''
      return {
        messageKey: ZOD_MESSAGE_KEYS.invalidType,
        params: {
          expected: textOf(issue.expected),
          expectedName: textOf(issue.expected),
          received,
          receivedName: received,
        },
      }
    }
    case 'invalid_value': {
      const values = Array.isArray(issue.values) ? issue.values : []
      if (values.length === 1) {
        return { messageKey: ZOD_MESSAGE_KEYS.invalidLiteral, params: { value: primitiveText(values[0]) } }
      }
      return { messageKey: ZOD_MESSAGE_KEYS.invalidOption, params: { values: values.map(primitiveText).join('|') } }
    }
    case 'too_big':
      return { messageKey: ZOD_MESSAGE_KEYS.tooBig, params: boundParams(issue, 'maximum') }
    case 'too_small':
      return { messageKey: ZOD_MESSAGE_KEYS.tooSmall, params: boundParams(issue, 'minimum') }
    case 'invalid_format': {
      const format = typeof issue.format === 'string' ? issue.format : ''
      if (format === 'regex') {
        return { messageKey: ZOD_MESSAGE_KEYS.invalidPattern, params: { pattern: textOf(issue.pattern) } }
      }
      const stringRule = ZOD_STRING_RULES[format]
      if (stringRule !== undefined) {
        return {
          messageKey: ZOD_MESSAGE_KEYS.invalidString,
          params: { rule: stringRule.rule, value: textOf(issue[stringRule.field]) },
        }
      }
      return { messageKey: ZOD_MESSAGE_KEYS.invalidFormat, params: { format, formatName: format } }
    }
    case 'not_multiple_of':
      return { messageKey: ZOD_MESSAGE_KEYS.notMultipleOf, params: { divisor: scalarText(issue.divisor) } }
    case 'unrecognized_keys': {
      const keys = Array.isArray(issue.keys) ? issue.keys.map(primitiveText) : []
      return { messageKey: ZOD_MESSAGE_KEYS.unrecognizedKeys, params: { count: keys.length, keys: keys.join(', ') } }
    }
    case 'invalid_key':
      return { messageKey: ZOD_MESSAGE_KEYS.invalidKey, params: { origin: originOf(issue) } }
    case 'invalid_element':
      return { messageKey: ZOD_MESSAGE_KEYS.invalidElement, params: { origin: originOf(issue) } }
    case 'invalid_union': {
      const options = Array.isArray(issue.options) ? issue.options.map((option) => `'${String(option)}'`) : []
      if (options.length > 0) {
        return { messageKey: ZOD_MESSAGE_KEYS.invalidDiscriminator, params: { options: options.join(' | ') } }
      }
      return { messageKey: ZOD_MESSAGE_KEYS.invalidInput }
    }
    default:
      return { messageKey: ZOD_MESSAGE_KEYS.invalidInput }
  }
}

export function zodDefaultIssueMessage(issue: unknown): ZodIssueMessage | null {
  if (!isRecord(issue) || typeof issue.message !== 'string') {
    return null
  }
  if (!isZodDefaultMessage(issue, issue.message)) {
    return null
  }
  return deriveZodMessage(issue, issue.message)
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
