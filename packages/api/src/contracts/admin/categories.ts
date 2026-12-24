import { idString, isoDateTime } from '@kobato/api/contracts/primitives'
import z from 'zod'

export const adminCategoryDto = z.object({
  id: idString,
  name: z.string().trim(),
  slug: z.string().trim(),
  cover: z.string().trim(),
  og: z.string().trim().nullable(),
  description: z.string().trim(),
  sortOrder: z.int(),
  postCount: z.int().nonnegative(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
})
export type AdminCategoryDto = z.output<typeof adminCategoryDto>

export const adminCategoriesListInput = z.object({ q: z.string().trim().optional() })
export type AdminCategoriesListInput = z.output<typeof adminCategoriesListInput>

export const adminCategoriesListOutputDto = z.object({ categories: z.array(adminCategoryDto), total: z.number() })
export type AdminCategoriesListOutput = z.output<typeof adminCategoriesListOutputDto>

export const adminCategoryUpsertInput = z.object({
  id: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1).max(20),
  slug: z.string().trim().optional(),
  cover: z.url().max(500),
  og: z.url().max(500).optional(),
  description: z.string().trim().max(999).optional(),
})
export type AdminCategoryUpsertInput = z.output<typeof adminCategoryUpsertInput>

export const adminCategoryUpsertOutputDto = z.object({ category: adminCategoryDto })
export type AdminCategoryUpsertOutput = z.output<typeof adminCategoryUpsertOutputDto>

export const adminCategoryIdInput = z.object({ id: z.string().trim().min(1) })
export type AdminCategoryIdInput = z.output<typeof adminCategoryIdInput>

export const adminCategoriesReorderInput = z.object({ orderedIds: z.array(z.string().trim().min(1)).min(1).max(500) })
export type AdminCategoriesReorderInput = z.output<typeof adminCategoriesReorderInput>

export const adminCategoriesReorderOutputDto = z.object({ categories: z.array(adminCategoryDto) })
export type AdminCategoriesReorderOutput = z.output<typeof adminCategoriesReorderOutputDto>
