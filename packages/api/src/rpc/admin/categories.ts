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
import { defineProcedure } from '../define-procedure'

export const adminCategoriesContract = {
  list: defineProcedure({ method: 'GET', path: '/admin/categories/list' })
    .input(adminCategoriesListInput)
    .output(adminCategoriesListOutputDto),
  upsert: defineProcedure({ method: 'POST', path: '/admin/categories/upsert' })
    .input(adminCategoryUpsertInput)
    .output(adminCategoryUpsertOutputDto),
  delete: defineProcedure({ method: 'POST', path: '/admin/categories/remove' })
    .input(adminCategoryIdInput)
    .output(voidOutput),
  reorder: defineProcedure({ method: 'POST', path: '/admin/categories/reorder' })
    .input(adminCategoriesReorderInput)
    .output(adminCategoriesReorderOutputDto),
}
