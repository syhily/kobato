import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { uiMessageIdSchema } from '@kobato/api/floor/i18n/ui-message-id'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const TUS_VERSION = '1.0.0'
export const TUS_BASE_PATHS = { admin: '/rpc/tus/admin', 'account-setup': '/rpc/tus/account/setup' } as const
export const TUS_APPEND_TIMEOUT_MS = 10 * 60_000
export const UPLOAD_CHUNK_SIZE_HEADER = 'X-Kobato-Upload-Chunk-Size'
export const UPLOAD_MAX_CHUNK_BYTES = 32 * 1024 * 1024
export const UPLOAD_STAGING_MAX_BYTES = 4 * 1024 * 1024 * 1024
export const UPLOAD_STAGING_MAX_COUNT = 1024
export const UPLOAD_MAX_PENDING_PER_OWNER = 8
export const UPLOAD_TURN_WAIT_MS = 30_000
export const UPLOAD_INCOMPLETE_TTL_MS = 72 * 60 * 60_000
export const UPLOAD_COMPLETE_TTL_MS = 7 * 24 * 60 * 60_000
export const UPLOAD_IDLE_EVICTION_MS = 60 * 60_000

export function uploadChunkSize(maxRequestBodySize: number): number {
  if (!Number.isSafeInteger(maxRequestBodySize) || maxRequestBodySize <= 0) {
    throw new RangeError('maxRequestBodySize must be a positive safe integer')
  }
  return Math.min(maxRequestBodySize, UPLOAD_MAX_CHUNK_BYTES)
}

export const idString = z.string().trim().regex(/^\d+$/, 'validation.form.numericId')
export const nullableIdString = idString.nullable()
export const optionalIdString = idString.optional()
export const isoDateTime = z.iso.datetime()
export const nullableIsoDateTime = isoDateTime.nullable()
export const nullishIsoDateTime = isoDateTime.nullish()

export const uploadFileFactsSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  contentType: z.string().trim().max(255),
  byteLength: z.int().nonnegative(),
})
export type UploadFileFacts = z.output<typeof uploadFileFactsSchema>

export const uploadTicketOutputSchema = z.object({
  id: z.uuid(),
  uploadUrl: z.string().trim(),
  chunkSize: z.int().positive(),
  expiresAt: isoDateTime,
})
export type UploadTicketOutput = z.output<typeof uploadTicketOutputSchema>

export const uploadIdInputSchema = z.object({ id: z.uuid() })
export type UploadIdInput = z.output<typeof uploadIdInputSchema>

export const uploadStatusInputSchema = uploadIdInputSchema
export type UploadStatusInput = UploadIdInput

export const uploadStatusOutputSchema = z.object({
  offset: z.int().nonnegative(),
  length: z.int().nonnegative(),
  chunkSize: z.int().positive(),
})
export type UploadStatusOutput = z.output<typeof uploadStatusOutputSchema>

export const uploadAppendInputSchema = z.object({ id: z.uuid(), offset: z.int().nonnegative() })
export type UploadAppendInput = z.output<typeof uploadAppendInputSchema>

export const uploadAppendOutputSchema = z.object({ offset: z.int().nonnegative() })
export type UploadAppendOutput = z.output<typeof uploadAppendOutputSchema>

export const uploadTerminateInputSchema = uploadIdInputSchema
export type UploadTerminateInput = UploadIdInput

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
