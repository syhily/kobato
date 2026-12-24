import type { AdminPageDetailDto, AdminPageDto } from '@kobato/api/contracts/admin/pages'
import type { AdminRevisionDto } from '@kobato/api/contracts/admin/revision'
import type { Database } from '@kobato/db/sqlite/database'

import {
  countPageMetas,
  type EntityListFiltersBase,
  listPageMetas,
} from '@kobato/db/sqlite/operations/content/entity-list'
import { findEntityMetaById } from '@kobato/db/sqlite/operations/content/entity-meta'
import {
  findContentById,
  findLatestRevision,
  listRevisions,
} from '@kobato/db/sqlite/operations/content/entity-revision'
import { toAdminRevisionDto } from '@kobato/server/domains/content/projection'
import { loadEngagementByOwnerIds } from '@kobato/server/domains/content/services/admin-list'
import { toAdminPageDto } from '@kobato/server/domains/pages/projection'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

export interface AdminPagesListResult {
  pages: AdminPageDto[]
  total: number
  hasMore: boolean
}

const DEFAULT_ADMIN_LIST_LIMIT = 100

function assertPageAccess(db: Database, id: number) {
  const meta = findEntityMetaById(db, 'page', id)
  if (meta === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotFound', { entity: 'page' }))
  }
  return meta
}

export async function listPagesForAdmin(
  db: Database,
  filters: EntityListFiltersBase = {},
): Promise<AdminPagesListResult> {
  const limit = filters.limit ?? DEFAULT_ADMIN_LIST_LIMIT
  const offset = filters.offset ?? 0
  const [rows, total] = await Promise.all([
    listPageMetas(db, { ...filters, limit, offset }),
    countPageMetas(db, filters),
  ])
  if (rows.length === 0) {
    return { pages: [], total, hasMore: false }
  }
  const engagement = await loadEngagementByOwnerIds(
    db,
    'page',
    rows.map((row) => row.id),
  )
  const pages = rows.map((row) => toAdminPageDto(row, engagement.get(row.id)))
  return { pages, total, hasMore: offset + rows.length < total }
}

export async function getPageDetailForAdmin(db: Database, id: number): Promise<AdminPageDetailDto> {
  const meta = assertPageAccess(db, id)
  const [latest, published] = await Promise.all([
    findLatestRevision(db, 'page', meta.id),
    meta.publishedRevisionId === null
      ? Promise.resolve(null)
      : Promise.resolve(findContentById(db, meta.publishedRevisionId)),
  ])
  return {
    page: toAdminPageDto(meta),
    latestRevision: latest === null ? null : toAdminRevisionDto(latest),
    publishedRevision: published === null ? null : toAdminRevisionDto(published),
  }
}

export async function listPageRevisionsForAdmin(db: Database, id: number): Promise<AdminRevisionDto[]> {
  assertPageAccess(db, id)
  const rows = await listRevisions(db, 'page', id)
  return rows.map(toAdminRevisionDto)
}
