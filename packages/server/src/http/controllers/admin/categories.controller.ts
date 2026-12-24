import { idFromString } from '@kobato/api/floor/utils/id'
import { adminCategoriesContract } from '@kobato/api/rpc/admin/categories'
import {
  deleteAdminCategory,
  reorderAdminCategories,
  upsertAdminCategory,
} from '@kobato/server/domains/taxonomies/categories/mutate'
import { listCategoriesForAdmin } from '@kobato/server/domains/taxonomies/categories/query'
import { implementForAccess } from '@kobato/server/http/orpc-base'
import { contentWrite } from '@kobato/server/http/rpc-cache'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

const impl = implementForAccess(adminCategoriesContract, 'admin')
const list = impl.list.handler(({ input, context }) => listCategoriesForAdmin(context.db, { q: input.q }))

const upsert = impl.upsert.use(contentWrite).handler(async ({ input, context }) => {
  const id = input.id !== undefined ? idFromString(input.id) : undefined
  const category = await upsertAdminCategory(
    context.db,
    {
      id,
      name: input.name,
      slug: input.slug,
      cover: input.cover,
      og: input.og,
      description: input.description ?? '',
    },
    context.settings,
  )
  return { category }
})

const remove = impl.delete.use(contentWrite).handler(async ({ input, context }) => {
  if (!(await deleteAdminCategory(context.db, idFromString(input.id)))) {
    throw new DomainError('NOT_FOUND', descriptorFor('taxonomy.error.notFound', { entity: 'category' }))
  }
})

const reorder = impl.reorder.use(contentWrite).handler(async ({ input, context }) => {
  const categories = await reorderAdminCategories(context.db, input.orderedIds)
  return { categories }
})

export const adminCategoriesRouter = impl.router({ list, upsert, delete: remove, reorder })
