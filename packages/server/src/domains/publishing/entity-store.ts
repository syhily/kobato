import type { AnyMetaRow } from '@kobato/db/sqlite/operations/content/entity-meta'
import type { EntityType } from '@kobato/db/sqlite/target'
import type { ContentRow, NewPageMeta, NewPostMeta, PageMetaRow, PostMetaRow } from '@kobato/db/sqlite/types'

import { type Database, type DbExecutor, runInTransaction } from '@kobato/db/sqlite/database'
import {
  insertPageMetaRow,
  insertPostMetaRow,
  restoreEntityMetaRow,
  softDeleteEntityMetaRow,
  updatePageMetaRow,
  updatePostMetaRow,
} from '@kobato/db/sqlite/operations/content/entity-meta'
import { findContentById } from '@kobato/db/sqlite/operations/content/entity-revision'
import { removePostSearchIndex } from '@kobato/db/sqlite/operations/content/post-search'
import { replacePostTagLinks } from '@kobato/db/sqlite/operations/content/post-tag'
import {
  assertSlugAvailable,
  claimSlugForRestore,
  deleteSlugRegistryRow,
  insertSlugRegistryRow,
  renameSlugRegistryRow,
} from '@kobato/db/sqlite/operations/content/slug-registry'
import { ensureTagRows } from '@kobato/db/sqlite/operations/taxonomy/tag'

export interface CreateEntityWithSlugInput {
  entityType: EntityType
  slug: string
  values: NewPostMeta | NewPageMeta
  tagSeeds?: { name: string; slug: string }[]
}

export interface UpdateEntityWithSlugInput {
  entityType: EntityType
  id: number
  slug: string
  slugChanged: boolean
  patch: Partial<NewPostMeta> | Partial<NewPageMeta>
  tagSeeds?: { name: string; slug: string }[]
}

export interface RestoreEntityResult {
  restored: boolean
  meta: AnyMetaRow | null
  slugConflict?: { occupantType: EntityType }
  slugStolen?: boolean
  publishedRevision: ContentRow | null
}

export function createEntityWithSlug(
  db: Database,
  input: CreateEntityWithSlugInput & { entityType: 'post'; values: NewPostMeta },
): PostMetaRow
export function createEntityWithSlug(
  db: Database,
  input: CreateEntityWithSlugInput & { entityType: 'page'; values: NewPageMeta },
): PageMetaRow
export function createEntityWithSlug(
  db: Database,
  input: CreateEntityWithSlugInput & ({ entityType: 'post' } | { entityType: 'page' }),
): PageMetaRow | PostMetaRow {
  if (input.entityType === 'post') {
    return runInTransaction(db, (tx) => {
      assertSlugAvailable(tx, 'post', input.slug)
      const inserted = insertPostMetaRow(tx, input.values)
      syncPostTagAssociationsInTx(tx, inserted.id, input.tagSeeds ?? [])
      insertSlugRegistryRow(tx, 'post', input.slug, inserted.id)
      return inserted
    })
  }
  return runInTransaction(db, (tx) => {
    assertSlugAvailable(tx, 'page', input.slug)
    const inserted = insertPageMetaRow(tx, input.values)
    insertSlugRegistryRow(tx, 'page', input.slug, inserted.id)
    return inserted
  })
}

export function updateEntityWithSlug(
  db: Database,
  input: UpdateEntityWithSlugInput & { entityType: 'post' },
): PostMetaRow | null
export function updateEntityWithSlug(
  db: Database,
  input: UpdateEntityWithSlugInput & { entityType: 'page' },
): PageMetaRow | null
export function updateEntityWithSlug(
  db: Database,
  input: UpdateEntityWithSlugInput & ({ entityType: 'post' } | { entityType: 'page' }),
): PageMetaRow | PostMetaRow | null {
  if (input.entityType === 'post') {
    return runInTransaction(db, (tx) => {
      if (input.slugChanged) {
        assertSlugAvailable(tx, 'post', input.slug, input.id)
      }
      const updated = updatePostMetaRow(tx, input.id, input.patch)
      if (updated === null) {
        return null
      }
      syncPostTagAssociationsInTx(tx, input.id, input.tagSeeds ?? [])
      if (input.slugChanged) {
        renameSlugRegistryRow(tx, 'post', input.id, input.slug)
      }
      return updated
    })
  }
  return runInTransaction(db, (tx) => {
    if (input.slugChanged) {
      assertSlugAvailable(tx, 'page', input.slug, input.id)
    }
    const updated = updatePageMetaRow(tx, input.id, input.patch)
    if (updated === null) {
      return null
    }
    if (input.slugChanged) {
      renameSlugRegistryRow(tx, 'page', input.id, input.slug)
    }
    return updated
  })
}

function syncPostTagAssociationsInTx(
  tx: DbExecutor,
  postId: number,
  tagSeeds: readonly { name: string; slug: string }[],
): void {
  ensureTagRows(tx, tagSeeds)
  replacePostTagLinks(
    tx,
    postId,
    tagSeeds.map((seed) => seed.name),
  )
}

export function softDeleteEntityWithSlug(db: Database, entityType: EntityType, entityId: number): boolean {
  return runInTransaction(db, (tx) => {
    const deleted = softDeleteEntityMetaRow(tx, entityType, entityId)
    if (!deleted) {
      return false
    }
    if (entityType === 'post') {
      removePostSearchIndex(tx, entityId)
    }
    deleteSlugRegistryRow(tx, entityType, entityId)
    return true
  })
}

export function restoreEntityReclaimingSlug(
  db: Database,
  entityType: EntityType,
  entityId: number,
): RestoreEntityResult {
  return runInTransaction(db, (tx) => {
    const meta = restoreEntityMetaRow(tx, entityType, entityId)
    if (meta === null) {
      return { restored: false, meta: null, publishedRevision: null }
    }
    const claim = claimSlugForRestore(tx, entityType, meta.slug, entityId)
    const result: RestoreEntityResult = { restored: true, meta, publishedRevision: null }
    if (!claim.claimed) {
      if (claim.reason === 'stolen') {
        result.slugStolen = true
      } else if (claim.occupantType !== undefined) {
        result.slugConflict = { occupantType: claim.occupantType }
      }
    }
    if (meta.published && meta.publishedRevisionId !== null) {
      result.publishedRevision = findContentById(tx, meta.publishedRevisionId)
    }
    return result
  })
}
