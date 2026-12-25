import { defaultLimitInputSchema, defaultOffsetInputSchema } from '@kobato/api/contracts/primitives'
import { commentBodySchema } from '@kobato/api/contracts/public/comments'
import { nullableVerbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

const myCommentItemDto = z.object({
  id: z.string().trim(),
  body: commentBodySchema,
  content: nullableVerbatimStringSchema,
  createdAtIso: z.string().trim(),
  deletedAtIso: z.string().trim().nullable(),
  deleteRequestedAtIso: z.string().trim().nullable(),
  isPending: z.boolean(),
  entity: z.object({ title: z.string().trim(), permalink: z.string().trim() }).nullable(),
  parent: z.object({ name: z.string().trim(), excerpt: z.string().trim(), isDeleted: z.boolean() }).nullable(),
})
export type MyCommentItem = z.output<typeof myCommentItemDto>

export const commentLoadMineInputSchema = z.object({
  offset: defaultOffsetInputSchema,
  limit: defaultLimitInputSchema,
  status: z.enum(['all', 'pending', 'deleteRequested', 'deleted']).optional(),
  q: z.string().trim().max(200).optional(),
  entity: z.string().trim().max(2048).optional(),
})
export type CommentLoadMineInput = z.input<typeof commentLoadMineInputSchema>

export const commentLoadMineOutputSchema = z.object({
  items: z.array(myCommentItemDto),
  total: z.int(),
  hasMore: z.boolean(),
})

export const commentSearchMineEntitiesInputSchema = z.object({ q: z.string().trim().max(100).optional() })
export const commentSearchMineEntitiesOutputSchema = z.object({
  entities: z.array(z.object({ value: z.string().trim(), label: z.string().trim() })),
})

export type MyCommentsStatus = 'all' | 'pending' | 'deleteRequested' | 'deleted'

export const commentsMyCountsOutputSchema = z.object({
  total: z.int().nonnegative(),
  pending: z.int().nonnegative(),
  deleteRequested: z.int().nonnegative(),
  deleted: z.int().nonnegative(),
})
export type CommentsMyCountsOutput = z.output<typeof commentsMyCountsOutputSchema>

export const commentsResolveEntityInputSchema = z.object({
  entity: z.string().trim().min(1).max(2048),
})
export const commentsResolveEntityOutputSchema = z
  .object({ value: z.string().trim(), label: z.string().trim() })
  .nullable()
export type CommentsResolveEntityOutput = z.output<typeof commentsResolveEntityOutputSchema>
