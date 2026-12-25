import { idString, isoDateTime } from '@kobato/api/contracts/primitives'
import z from 'zod'

const adminCategoryDto = z.object({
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

export const adminCategoriesListOutputDto = z.object({ categories: z.array(adminCategoryDto), total: z.number() })

export const adminCategoryUpsertInput = z.object({
  id: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1).max(20),
  slug: z.string().trim().optional(),
  cover: z.url().max(500),
  og: z.url().max(500).optional(),
  description: z.string().trim().max(999).optional(),
})

export const adminCategoryUpsertOutputDto = z.object({ category: adminCategoryDto })

export const adminCategoryIdInput = z.object({ id: z.string().trim().min(1) })

export const adminCategoriesReorderInput = z.object({ orderedIds: z.array(z.string().trim().min(1)).min(1).max(500) })

export const adminCategoriesReorderOutputDto = z.object({ categories: z.array(adminCategoryDto) })
