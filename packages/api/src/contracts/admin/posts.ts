import { adminMetaBaseDto, upsertMetaBaseSchema } from '@kobato/api/contracts/admin/content-admin-base'
import { adminRevisionDto } from '@kobato/api/contracts/admin/revision'
import { nullableIdString, nullableIsoDateTime, optionalSafeBoolean } from '@kobato/api/contracts/primitives'
import { slugShapeSchema } from '@kobato/api/floor/utils/slug'
import z from 'zod'

export const adminPostIdInput = z.object({ id: z.string().trim().min(1) })
export type AdminPostIdInput = z.output<typeof adminPostIdInput>

export const listPostsSchema = z.object({
  q: z.string().trim().max(100).optional(),
  deletedStatus: z.enum(['all', 'deleted', 'normal']).default('normal'),
  offset: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  categoryId: z.coerce.number().int().optional(),
  tag: z.string().trim().max(20).optional(),
  published: optionalSafeBoolean,
  visible: optionalSafeBoolean,
  sortBy: z.enum(['publishedAt', 'updatedAt']).default('publishedAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  authorId: z.coerce.number().int().optional(),
})
export type ListPostsInput = z.output<typeof listPostsSchema>

export const upsertPostMetaSchema = z.object({
  ...upsertMetaBaseSchema.shape,
  visible: optionalSafeBoolean,
  pinnedAt: z.iso.datetime({ offset: true }).nullish(),
  categoryId: z.coerce.number().int().nullish(),
  tags: z.array(z.string().trim().max(20)).default([]),
  alias: z.array(slugShapeSchema).default([]),
})
export type UpsertPostMetaInput = z.output<typeof upsertPostMetaSchema>

export const adminPostDto = z.object({
  ...adminMetaBaseDto.shape,
  visible: z.boolean(),
  category: z.string().trim(),
  categoryId: nullableIdString,
  tags: z.array(z.string().trim()),
  alias: z.array(z.string().trim()),
  pinnedAt: nullableIsoDateTime,
  firstPublishedAt: nullableIsoDateTime,
})
export type AdminPostDto = z.output<typeof adminPostDto>

export const adminPostUnpublishOutputDto = z.object({ post: adminPostDto })
export type AdminPostUnpublishOutput = z.output<typeof adminPostUnpublishOutputDto>

export const adminPostUpsertMetaOutputDto = z.object({ post: adminPostDto })
export type AdminPostUpsertMetaOutput = z.output<typeof adminPostUpsertMetaOutputDto>

export const adminPostDetailDto = z.object({
  post: adminPostDto,
  latestRevision: z.union([adminRevisionDto, z.null()]),
  publishedRevision: z.union([adminRevisionDto, z.null()]),
})
export type AdminPostDetailDto = z.output<typeof adminPostDetailDto>

export const listPostsOutputDto = z.object({
  posts: z.array(adminPostDto),
  total: z.int().nonnegative(),
  hasMore: z.boolean(),
})
export type ListPostsOutput = z.output<typeof listPostsOutputDto>

export const listPostRevisionsOutputDto = z.object({
  revisions: z.array(adminRevisionDto),
})
export type ListPostRevisionsOutput = z.output<typeof listPostRevisionsOutputDto>

export const draftSummaryDto = z.object({
  id: z.string().trim(),
  title: z.string().trim(),
  updatedAtIso: z.string().trim(),
})
export type DraftSummary = z.output<typeof draftSummaryDto>

export const adminPostsMySummaryOutputSchema = z.object({
  draftCount: z.int().nonnegative(),
  publishedCount: z.int().nonnegative(),
  recentDrafts: z.array(draftSummaryDto),
  recentPublished: z.array(draftSummaryDto),
})
export type AdminPostsMySummaryOutput = z.output<typeof adminPostsMySummaryOutputSchema>
