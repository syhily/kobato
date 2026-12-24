import {
  adminCategoriesListInput,
  adminCategoriesListOutputDto,
  adminCategoriesReorderInput,
  adminCategoriesReorderOutputDto,
  adminCategoryIdInput,
  adminCategoryUpsertInput,
  adminCategoryUpsertOutputDto,
} from '../../contracts/admin/categories'
import { voidOutput } from '../../contracts/primitives'
import { defineMutation, defineQuery } from '../define-procedure'

export const adminCategoriesContract = {
  list: defineQuery().input(adminCategoriesListInput).output(adminCategoriesListOutputDto),
  upsert: defineMutation().input(adminCategoryUpsertInput).output(adminCategoryUpsertOutputDto),
  delete: defineMutation().input(adminCategoryIdInput).output(voidOutput),
  reorder: defineMutation().input(adminCategoriesReorderInput).output(adminCategoriesReorderOutputDto),
}
