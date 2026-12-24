import type { Assert, Equals } from '@kobato/api/floor/utils/type-equals'

import { idString, isoDateTime, nullableIsoDateTime } from '@kobato/api/contracts/primitives'
import { WEBMENTION_TYPES } from '@kobato/api/contracts/public/webmentions'
import { nullableVerbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const WEBMENTION_STATUSES = ['pending', 'approved', 'rejected', 'hidden'] as const
export type WebmentionStatus = (typeof WEBMENTION_STATUSES)[number]

export const WEBMENTION_VERIFY_STATUSES = ['verified', 'failed'] as const
export type WebmentionVerifyStatus = (typeof WEBMENTION_VERIFY_STATUSES)[number]

export const WEBMENTION_OUTBOX_STATUSES = ['pending', 'sent', 'no-endpoint', 'failed'] as const
export type WebmentionOutboxStatus = (typeof WEBMENTION_OUTBOX_STATUSES)[number]

export const adminWebmentionDto = z.object({
  id: idString,
  sourceUrl: z.string().trim(),
  targetUrl: z.string().trim(),
  targetType: z.enum(['post', 'page']),
  status: z.enum(WEBMENTION_STATUSES),
  type: z.enum(WEBMENTION_TYPES),
  authorName: z.string().trim().nullable(),
  title: z.string().trim().nullable(),
  summary: nullableVerbatimStringSchema,
  verificationStatus: z.enum(WEBMENTION_VERIFY_STATUSES),
  lastVerifiedAt: nullableIsoDateTime,
  lastError: z.string().trim().nullable(),
  verifyFailStreak: z.int(),
  createdAt: isoDateTime,
})
export type AdminWebmentionWire = z.output<typeof adminWebmentionDto>

export const adminWebmentionOutboxDto = z.object({
  id: idString,
  sourceUrl: z.string().trim(),
  targetUrl: z.string().trim(),
  endpoint: z.string().trim().nullable(),
  status: z.enum(WEBMENTION_OUTBOX_STATUSES),
  attempts: z.int(),
  nextRetryAt: nullableIsoDateTime,
  lastError: z.string().trim().nullable(),
  sentAt: nullableIsoDateTime,
  createdAt: isoDateTime,
})
export type AdminWebmentionOutboxWire = z.output<typeof adminWebmentionOutboxDto>

export const webmentionStatusCountsSchema = z.object({
  all: z.int(),
  pending: z.int(),
  approved: z.int(),
  rejected: z.int(),
  hidden: z.int(),
})
export type WebmentionStatusCounts = z.output<typeof webmentionStatusCountsSchema>

type _WebmentionStatusCountsParity = Assert<
  Equals<keyof WebmentionStatusCounts, 'all' | (typeof WEBMENTION_STATUSES)[number]>
>

export const webmentionOutboxStatusCountsSchema = z.object({
  all: z.int(),
  pending: z.int(),
  sent: z.int(),
  'no-endpoint': z.int(),
  failed: z.int(),
})
export type WebmentionOutboxStatusCounts = z.output<typeof webmentionOutboxStatusCountsSchema>

type _WebmentionOutboxStatusCountsParity = Assert<
  Equals<keyof WebmentionOutboxStatusCounts, 'all' | (typeof WEBMENTION_OUTBOX_STATUSES)[number]>
>

export const adminWebmentionListSchema = z.object({
  offset: z.number().min(0),
  limit: z.number().min(1).max(100),
  status: z.enum(['all', ...WEBMENTION_STATUSES]).optional(),
})
export type AdminWebmentionListInput = z.output<typeof adminWebmentionListSchema>

export const adminWebmentionOutboxListSchema = z.object({
  offset: z.number().min(0),
  limit: z.number().min(1).max(100),
  status: z.enum(['all', ...WEBMENTION_OUTBOX_STATUSES]).optional(),
})
export type AdminWebmentionOutboxListInput = z.output<typeof adminWebmentionOutboxListSchema>

export const adminWebmentionIdInput = z.object({ id: z.string().trim() })
export type AdminWebmentionIdInput = z.output<typeof adminWebmentionIdInput>

export const adminWebmentionsLoadAllOutputDto = z.object({
  mentions: z.array(adminWebmentionDto),
  total: z.int(),
  hasMore: z.boolean(),
  statusCounts: webmentionStatusCountsSchema,
})
export type AdminWebmentionsLoadAllOutput = z.output<typeof adminWebmentionsLoadAllOutputDto>

export const adminWebmentionOutboxOutputDto = z.object({
  rows: z.array(adminWebmentionOutboxDto),
  total: z.int(),
  hasMore: z.boolean(),
  statusCounts: webmentionOutboxStatusCountsSchema,
})
export type AdminWebmentionOutboxOutput = z.output<typeof adminWebmentionOutboxOutputDto>

export const adminWebmentionsPendingCountOutputSchema = z.int().nonnegative()
