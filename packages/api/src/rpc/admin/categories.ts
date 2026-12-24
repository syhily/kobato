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
  list: defineQuery().input(adminCategoriesListInput).output(adminCategoriesListOutputDto),
  upsert: defineMutation().input(adminCategoryUpsertInput).output(adminCategoryUpsertOutputDto),
  delete: defineMutation().input(adminCategoryIdInput).output(voidOutput),
  reorder: defineMutation().input(adminCategoriesReorderInput).output(adminCategoriesReorderOutputDto),
}
