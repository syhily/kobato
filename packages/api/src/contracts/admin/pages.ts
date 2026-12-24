import { adminMetaBaseDto, upsertMetaBaseSchema } from '@kobato/api/contracts/admin/content-admin-base'
import { adminRevisionDto } from '@kobato/api/contracts/admin/revision'
import { optionalSafeBoolean } from '@kobato/api/contracts/primitives'
import z from 'zod'

export const adminPageIdInput = z.object({ id: z.string().trim().min(1) })
export type AdminPageIdInput = z.output<typeof adminPageIdInput>

export const listPagesSchema = z.object({
  q: z.string().trim().max(100).optional(),
  deletedStatus: z.enum(['all', 'deleted', 'normal']).default('normal'),
  published: optionalSafeBoolean,
  authorId: z.coerce.number().int().optional(),
  offset: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})
export type ListPagesInput = z.output<typeof listPagesSchema>

export const upsertPageMetaSchema = z.object({
  ...upsertMetaBaseSchema.shape,
  showFriends: optionalSafeBoolean,
})
export type UpsertPageMetaInput = z.output<typeof upsertPageMetaSchema>

export const adminPageDto = z.object({
  ...adminMetaBaseDto.shape,
  showFriends: z.boolean(),
})
export type AdminPageDto = z.output<typeof adminPageDto>

export const adminPageUnpublishOutputDto = z.object({ page: adminPageDto })
export type AdminPageUnpublishOutput = z.output<typeof adminPageUnpublishOutputDto>

export const adminPageUpsertMetaOutputDto = z.object({ page: adminPageDto })
export type AdminPageUpsertMetaOutput = z.output<typeof adminPageUpsertMetaOutputDto>

export const adminPageDetailDto = z.object({
  page: adminPageDto,
  latestRevision: z.union([adminRevisionDto, z.null()]),
  publishedRevision: z.union([adminRevisionDto, z.null()]),
})
export type AdminPageDetailDto = z.output<typeof adminPageDetailDto>

export const listPagesOutputDto = z.object({
  pages: z.array(adminPageDto),
  total: z.int().nonnegative(),
  hasMore: z.boolean(),
})
export type ListPagesOutput = z.output<typeof listPagesOutputDto>

export const listPageRevisionsOutputDto = z.object({
  revisions: z.array(adminRevisionDto),
})
export type ListPageRevisionsOutput = z.output<typeof listPageRevisionsOutputDto>
