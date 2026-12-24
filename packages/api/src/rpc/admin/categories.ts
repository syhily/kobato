import {
  adminCategoriesListInput,
  adminCategoriesListOutputDto,
  adminCategoriesReorderInput,
  adminCategoriesReorderOutputDto,
  adminCategoryIdInput,
  adminCategoryUpsertInput,
  adminCategoryUpsertOutputDto,
} from '@kobato/api/contracts/admin/categories'
import { voidOutput } from '@kobato/api/contracts/primitives'
import { auditMeta } from '@kobato/api/rpc/audit-meta'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminCategoriesContract = {
  list: defineQuery({ access: 'admin' }).input(adminCategoriesListInput).output(adminCategoriesListOutputDto),
  upsert: defineMutation({ access: 'admin' })
    .input(adminCategoryUpsertInput)
    .output(adminCategoryUpsertOutputDto)
    .meta(
      auditMeta(adminCategoryUpsertInput, adminCategoryUpsertOutputDto, {
        resourceType: 'category',
        action: (input) => (input.id === undefined ? 'category_created' : 'category_updated'),
        resourceId: (_input, output) => output.category.id,
      }),
    ),
  delete: defineMutation({ access: 'admin' })
    .input(adminCategoryIdInput)
    .output(voidOutput)
    .meta(
      auditMeta(adminCategoryIdInput, voidOutput, {
        resourceType: 'category',
        action: 'category_deleted',
        resourceId: (input) => input.id,
      }),
    ),
  reorder: defineMutation({ access: 'admin' })
    .input(adminCategoriesReorderInput)
    .output(adminCategoriesReorderOutputDto)
    .meta(
      auditMeta(adminCategoriesReorderInput, adminCategoriesReorderOutputDto, {
        resourceType: 'category',
        action: 'categories_reordered',
        details: (input) => ({ count: input.orderedIds.length }),
      }),
    ),
}
