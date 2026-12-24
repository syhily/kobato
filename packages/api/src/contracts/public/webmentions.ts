import { idString, isoDateTime } from '@kobato/api/contracts/primitives'
import { nullableVerbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const WEBMENTION_TYPES = ['mention', 'reply', 'like', 'repost'] as const
export type WebmentionType = (typeof WEBMENTION_TYPES)[number]

export const publicWebmentionDto = z.object({
  id: idString,
  sourceUrl: z.string().trim(),
  type: z.enum(WEBMENTION_TYPES),
  authorName: z.string().trim().nullable(),
  title: z.string().trim().nullable(),
  summary: nullableVerbatimStringSchema,
  createdAt: isoDateTime,
})
export type PublicWebmentionWire = z.output<typeof publicWebmentionDto>

export const webmentionPublicListSchema = z.object({ page_key: z.string().trim() })

export const webmentionPublicListOutputSchema = z.object({ webmentions: z.array(publicWebmentionDto) })
export type WebmentionPublicListOutput = z.output<typeof webmentionPublicListOutputSchema>

export const webmentionReceiveInputSchema = z.object({
  source: z.string().trim(),
  target: z.string().trim(),
})
export type WebmentionReceiveInput = z.output<typeof webmentionReceiveInputSchema>

export const webmentionAcceptedSchema = z.object({ kind: z.literal('accepted') })
export const webmentionInvalidSchema = z.object({ kind: z.literal('invalid'), message: z.string().trim() })
export const webmentionDisabledSchema = z.object({ kind: z.literal('disabled'), message: z.string().trim() })

export const webmentionReceiveOutputSchema = z.union([
  webmentionAcceptedSchema,
  webmentionInvalidSchema,
  webmentionDisabledSchema,
])
export type WebmentionReceiveOutput = z.output<typeof webmentionReceiveOutputSchema>
