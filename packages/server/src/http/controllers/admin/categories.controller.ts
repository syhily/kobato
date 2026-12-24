import type { AdminCategoryUpsertInput } from '@kobato/api/contracts/admin/categories'

import { adminCategoriesContract } from '@kobato/api/rpc/admin/categories'

import { recordAuditEventFromContext } from '../../../domains/audit/services/record'
import {
  deleteAdminCategory,
  reorderAdminCategories,
  upsertAdminCategory,
} from '../../../domains/taxonomies/categories/services/mutate'
import { listCategoriesForAdmin } from '../../../domains/taxonomies/categories/services/query'
import { implementAdmin } from '../../orpc-base'
import { contentWrite } from '../../rpc-cache'
import { makeSimpleEntityVerbs } from './entity-shared'

const impl = implementAdmin(adminCategoriesContract)

const list = impl.list.handler(({ input, context }) => listCategoriesForAdmin(context.db, { q: input.q }))

const verbs = makeSimpleEntityVerbs({
  entity: 'category',
  key: 'category',
  notFoundMessage: 'taxonomy.error.notFound',
  notFoundParams: { entity: 'category' },
  passViewer: false,
  domainInput: (id, input: AdminCategoryUpsertInput) => ({
    id,
    name: input.name,
    slug: input.slug,
    cover: input.cover,
    og: input.og,
    description: input.description ?? '',
  }),
  upsert: upsertAdminCategory,
  remove: deleteAdminCategory,
})

const upsert = impl.upsert.use(contentWrite).handler(verbs.upsert)

const remove = impl.delete.use(contentWrite).handler(verbs.delete)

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
