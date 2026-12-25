import { idString, isoDateTime, limitInputSchema, offsetInputSchema } from '@kobato/api/contracts/primitives'
import z from 'zod'

const adminTagDto = z.object({
  id: idString,
  name: z.string().trim(),
  slug: z.string().trim(),
  ogImage: z.string().trim(),
  postCount: z.int().nonnegative(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
})
export type AdminTagDto = z.output<typeof adminTagDto>

export const adminTagsListInput = z.object({
  q: z.string().trim().optional(),
  offset: offsetInputSchema,
  limit: limitInputSchema,
})
export type AdminTagsListInput = z.output<typeof adminTagsListInput>

export const adminTagsListOutputDto = z.object({
  tags: z.array(adminTagDto),
  total: z.number(),
  hasMore: z.boolean(),
})
export type AdminTagsListOutput = z.output<typeof adminTagsListOutputDto>

export const adminTagUpsertInput = z.object({
  id: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1).max(20),
  slug: z.string().trim().optional(),
  ogImage: z.string().trim().optional(),
})
export type AdminTagUpsertInput = z.output<typeof adminTagUpsertInput>

export const adminTagUpsertOutputDto = z.object({ tag: adminTagDto })
export type AdminTagUpsertOutput = z.output<typeof adminTagUpsertOutputDto>

export const adminTagIdInput = z.object({ id: z.string().trim().min(1) })
export type AdminTagIdInput = z.output<typeof adminTagIdInput>
