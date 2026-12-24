import { idFromString } from '@kobato/api/floor/utils/id'
import { adminCategoriesContract } from '@kobato/api/rpc/admin/categories'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import {
  deleteAdminCategory,
  reorderAdminCategories,
  upsertAdminCategory,
} from '@kobato/server/domains/taxonomies/categories/mutate'
import { listCategoriesForAdmin } from '@kobato/server/domains/taxonomies/categories/query'
import { simpleEntityAuditActions } from '@kobato/server/http/controllers/admin/entity-shared'
import { implementForAccess } from '@kobato/server/http/orpc-base'
import { contentWrite } from '@kobato/server/http/rpc-cache'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

const impl = implementForAccess(adminCategoriesContract, 'admin')
const auditActions = simpleEntityAuditActions('category')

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
  recordAuditEventFromContext(context, {
    action: id === undefined ? auditActions.created : auditActions.updated,
    resourceType: 'category',
    resourceId: category.id,
  })
  return { category }
})

const remove = impl.delete.use(contentWrite).handler(async ({ input, context }) => {
  if (!(await deleteAdminCategory(context.db, idFromString(input.id)))) {
    throw new DomainError('NOT_FOUND', descriptorFor('taxonomy.error.notFound', { entity: 'category' }))
  }
  recordAuditEventFromContext(context, {
    action: auditActions.deleted,
    resourceType: 'category',
    resourceId: input.id,
  })
})

const reorder = impl.reorder.use(contentWrite).handler(async ({ input, context }) => {
  const categories = await reorderAdminCategories(context.db, input.orderedIds)
  recordAuditEventFromContext(context, {
    action: 'categories_reordered',
    resourceType: 'category',
    details: { count: input.orderedIds.length },
  })
  return { categories }
})

export const adminCategoriesRouter = impl.router({ list, upsert, delete: remove, reorder })
