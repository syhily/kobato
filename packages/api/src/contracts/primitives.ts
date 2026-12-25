import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { uiMessageIdSchema } from '@kobato/api/floor/i18n/ui-message-id'
import { typedKeys } from '@kobato/api/floor/utils/type-guards'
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

export const roleSchema = z.enum(['admin', 'author', 'visitor'])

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

export function uploadFileFacts(file: File): UploadFileFacts {
  return { fileName: file.name, contentType: file.type, byteLength: file.size }
}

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

const safeBoolean = z
  .union([z.literal('true'), z.literal('false'), z.boolean()])
  .transform((v) => (v === 'true' ? true : v === 'false' ? false : v))
export const optionalSafeBoolean = safeBoolean.optional()

export const successDto = z.object({ success: z.boolean() })
export type SuccessOutput = z.output<typeof successDto>

export const okDto = z.object({ ok: z.literal(true) })
export type OkOutput = z.output<typeof okDto>

export const voidOutput = z.void()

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

export function splitMergePatch<T extends { id: string }>(input: T): { id: string; patch: Partial<Omit<T, 'id'>> } {
  const { id, ...rest } = input
  const patch: Partial<Omit<T, 'id'>> = {}
  for (const key of typedKeys(rest)) {
    const value = rest[key]
    if (value !== undefined) {
      patch[key] = value
    }
  }
  return { id, patch }
}

export const offsetInputSchema = z.coerce.number().int().min(0).optional()
export const limitInputSchema = z.coerce.number().int().min(1).max(100).optional()
export const imageLimitInputSchema = z.coerce.number().int().min(1).max(200).optional()
export const searchLimitInputSchema = z.coerce.number().int().min(1).max(100).optional()
export const autocompleteLimitInputSchema = z.coerce.number().int().min(1).max(50).default(20)
export const requiredOffsetInputSchema = z.coerce.number().int().min(0)
export const requiredLimitInputSchema = z.coerce.number().int().min(1).max(100)
export const defaultOffsetInputSchema = z.coerce.number().int().min(0).default(0)
export const defaultLimitInputSchema = z.coerce.number().int().min(1).max(100).default(20)
export const optionalSortOrderSchema = z.enum(['asc', 'desc']).optional()
export const defaultSortOrderSchema = z.enum(['asc', 'desc']).default('desc')
