import type { ErrorMessageDescriptor, ErrorMessageParams } from '@kobato/api/contracts/primitives'
import type { Database } from '@kobato/db/sqlite/database'

import { listPostTitlesByCategoryId, listPostTitlesByTag } from '@kobato/db/sqlite/operations/content/post-taxonomy'
import {
  deleteCategory,
  findCategoryById,
  findCategoryByName,
  findCategoryBySlug,
} from '@kobato/db/sqlite/operations/taxonomy/category'
import { deleteTag, findTagById, findTagByName, findTagBySlug } from '@kobato/db/sqlite/operations/taxonomy/tag'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

export type TaxonomyEntityKind = 'category' | 'tag'

const NAME_TAKEN_ISSUE = {
  messageKey: 'taxonomy.error.nameTakenIssue',
  fallbackMessage: 'Name is already taken',
} as const satisfies ErrorMessageDescriptor
const SLUG_TAKEN_ISSUE = {
  messageKey: 'taxonomy.error.slugTakenIssue',
  fallbackMessage: 'Slug is already taken',
} as const satisfies ErrorMessageDescriptor

export function previewTitles(titles: readonly string[]): string {
  const preview = titles.slice(0, 5).join(', ')
  return titles.length > 5 ? `${preview}…` : preview
}

function duplicateName(name: string, entity: TaxonomyEntityKind): DomainError {
  return new DomainError('CONFLICT', descriptorFor('taxonomy.error.nameTaken', { entity, name }), [
    { ...NAME_TAKEN_ISSUE, path: ['name'] },
  ])
}

function duplicateSlug(slug: string): DomainError {
  return new DomainError('CONFLICT', descriptorFor('taxonomy.error.slugTaken', { slug }), [
    { ...SLUG_TAKEN_ISSUE, path: ['slug'] },
  ])
}

export function taxonomyNotFound(entity: TaxonomyEntityKind): DomainError {
  return new DomainError('NOT_FOUND', descriptorFor('taxonomy.error.notFound', { entity }))
}

function taxonomyOps(entity: TaxonomyEntityKind) {
  return entity === 'category'
    ? {
        findById: findCategoryById,
        findByName: findCategoryByName,
        findBySlug: findCategoryBySlug,
        deleteRow: deleteCategory,
        listPostTitles: (db: Database, row: { id: number }) => listPostTitlesByCategoryId(db, row.id),
      }
    : {
        findById: findTagById,
        findByName: findTagByName,
        findBySlug: findTagBySlug,
        deleteRow: deleteTag,
        listPostTitles: (db: Database, row: { id: number; name: string }) => listPostTitlesByTag(db, row.name),
      }
}

export async function assertUniqueTaxonomyNameAndSlug(
  db: Database,
  entity: TaxonomyEntityKind,
  input: { id?: number; name: string; slug: string },
): Promise<void> {
  const ops = taxonomyOps(entity)
  const dupName = await ops.findByName(db, input.name)
  if (dupName !== null && dupName.id !== input.id) {
    throw duplicateName(input.name, entity)
  }
  const dupSlug = await ops.findBySlug(db, input.slug)
  if (dupSlug !== null && dupSlug.id !== input.id) {
    throw duplicateSlug(input.slug)
  }
}

export async function deleteUnusedTaxonomy(db: Database, entity: TaxonomyEntityKind, id: number): Promise<boolean> {
  const ops = taxonomyOps(entity)
  const existing = await ops.findById(db, id)
  if (existing === null) {
    return false
  }
  const titles = await ops.listPostTitles(db, existing)
  if (titles.length > 0) {
    const params: ErrorMessageParams = {
      entity,
      name: existing.name,
      count: titles.length,
      preview: previewTitles(titles),
    }
    throw new DomainError('CONFLICT', descriptorFor('taxonomy.error.blockedByPosts', params))
  }
  return ops.deleteRow(db, id)
}
