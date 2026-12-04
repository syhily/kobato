import type { AdminPageDetailDto, AdminPageDto } from '@kobato/api/contracts/admin/pages'
import type { Database } from '@kobato/db/sqlite/database'

import {
  countPageMetas,
  type EntityListFiltersBase,
  listPageMetas,
} from '@kobato/db/sqlite/operations/content/entity-list'
import { makeEntityAdminQuery } from '@kobato/server/domains/content/entities/admin-query'
import { pageDescriptor } from '@kobato/server/domains/pages/descriptor'

export interface AdminPagesListResult {
  pages: AdminPageDto[]
  total: number
  hasMore: boolean
}

export const pageAdminQuery = makeEntityAdminQuery(pageDescriptor, {
  listMetas: listPageMetas,
  countMetas: countPageMetas,
})

export async function listPagesForAdmin(
  db: Database,
  filters: EntityListFiltersBase = {},
): Promise<AdminPagesListResult> {
  const { items, total, hasMore } = await pageAdminQuery.listForAdmin(db, filters)
  return { pages: items, total, hasMore }
}

export async function getPageDetailForAdmin(db: Database, id: number): Promise<AdminPageDetailDto> {
  const { meta, latestRevision, publishedRevision } = await pageAdminQuery.getDetailForAdmin(db, id)
  return { page: meta, latestRevision, publishedRevision }
}
