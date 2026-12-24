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
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminCategoriesContract = {
  list: defineQuery({ access: 'admin' }).input(adminCategoriesListInput).output(adminCategoriesListOutputDto),
  upsert: defineMutation({ access: 'admin' }).input(adminCategoryUpsertInput).output(adminCategoryUpsertOutputDto),
  delete: defineMutation({ access: 'admin' }).input(adminCategoryIdInput).output(voidOutput),
  reorder: defineMutation({ access: 'admin' })
    .input(adminCategoriesReorderInput)
    .output(adminCategoriesReorderOutputDto),
}
