import type { AdminCategoryDto } from '@kobato/api/contracts/admin/categories'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { CategoryRow } from '@kobato/db/sqlite/types'
import type { OgWarmTarget } from '@kobato/server/domains/publishing/types'
import type { UpsertCategoryInputs } from '@kobato/server/domains/taxonomies/categories/projection'

import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { idFromString } from '@kobato/api/floor/utils/id'
import { countPostsByTaxonomy } from '@kobato/db/sqlite/operations/content/post-taxonomy'
import {
  findCategoryById,
  insertCategory,
  listPublicCategoryRows,
  reorderCategories,
  updateCategory,
} from '@kobato/db/sqlite/operations/taxonomy/category'
import { invalidateContent } from '@kobato/server/domains/publishing/service'
import { toAdminCategoryDto } from '@kobato/server/domains/taxonomies/categories/projection'
import {
  assertUniqueTaxonomyNameAndSlug,
  deleteUnusedTaxonomy,
  taxonomyNotFound,
} from '@kobato/server/domains/taxonomies/shared'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { resolveSlug } from '@kobato/server/infra/slug/resolve'

function categoryOgTarget(row: CategoryRow, settings: BlogSettingsBundle | null): OgWarmTarget {
  return {
    slug: `cat-${row.slug}`,
    title: row.name,
    summary: row.description || requireBlogSettingsSection('siteIdentity', settings).description,
    cover: row.cover,
  }
}

export async function upsertAdminCategory(
  db: Database,
  input: UpsertCategoryInputs,
  settings: BlogSettingsBundle | null,
): Promise<AdminCategoryDto> {
  const slug = resolveSlug(input.slug, input.name, { entity: 'taxonomy' })

  const values = {
    name: input.name,
    slug,
    cover: input.cover,
    og: input.og,
    description: input.description,
    ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
  }
  if (input.id === undefined) {
    await assertUniqueTaxonomyNameAndSlug(db, 'category', { name: input.name, slug })
    const row = await insertCategory(db, values)
    invalidateContent({ entity: 'category' }, categoryOgTarget(row, settings))
    const counts = await countPostsByTaxonomy(db, { kind: 'category', gate: 'admin', name: row.name })
    return toAdminCategoryDto(row, counts.get(row.name) ?? 0)
  }

  const existing = await findCategoryById(db, input.id)
  if (existing === null) {
    throw taxonomyNotFound('category')
  }
  await assertUniqueTaxonomyNameAndSlug(db, 'category', { id: input.id, name: input.name, slug })
  const updated = await updateCategory(db, input.id, values)
  if (updated === null) {
    throw taxonomyNotFound('category')
  }
  invalidateContent({ entity: 'category' }, categoryOgTarget(updated, settings))
  const counts = await countPostsByTaxonomy(db, { kind: 'category', gate: 'admin', name: updated.name })
  return toAdminCategoryDto(updated, counts.get(updated.name) ?? 0)
}

export async function reorderAdminCategories(db: Database, orderedIds: readonly string[]): Promise<AdminCategoryDto[]> {
  const seen = new Set<string>()
  for (const id of orderedIds) {
    if (seen.has(id)) {
      throw new DomainError('BAD_REQUEST', descriptorFor('taxonomy.error.duplicateOrderIds'))
    }
    seen.add(id)
  }

  const liveRows = await listPublicCategoryRows(db)
  if (liveRows.length !== orderedIds.length) {
    throw new DomainError('CONFLICT', descriptorFor('taxonomy.error.orderStale'))
  }
  const liveIds = new Set(liveRows.map((row) => String(row.id)))
  for (const id of orderedIds) {
    if (!liveIds.has(id)) {
      throw new DomainError('CONFLICT', descriptorFor('taxonomy.error.orderStale'))
    }
  }

  const [updated, counts] = await Promise.all([
    reorderCategories(
      db,
      orderedIds.map((id) => idFromString(id)),
    ),
    countPostsByTaxonomy(db, { kind: 'category', gate: 'admin' }),
  ])
  invalidateContent({ entity: 'category' })
  return updated.map((row) => toAdminCategoryDto(row, counts.get(row.name) ?? 0))
}

export async function deleteAdminCategory(db: Database, id: number): Promise<boolean> {
  const result = await deleteUnusedTaxonomy(db, 'category', id)
  if (result) {
    invalidateContent({ entity: 'category' })
  }
  return result
}
