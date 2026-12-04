import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { uiMessageIdSchema } from '@kobato/api/floor/i18n/ui-message-id'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const idString = z.string().trim().regex(/^\d+$/, 'numeric id required')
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
