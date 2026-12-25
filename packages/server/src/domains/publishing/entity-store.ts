import type { Database, DbExecutor } from '@kobato/db/sqlite/database'
import type { EntityType } from '@kobato/db/sqlite/target'
import type { ContentRow, PageMetaRow, PostMetaRow } from '@kobato/db/sqlite/types'

import { runInTransaction } from '@kobato/db/sqlite/database'
import { restoreEntityMetaRow, softDeleteEntityMetaRow } from '@kobato/db/sqlite/operations/content/entity-meta'
import { findContentById } from '@kobato/db/sqlite/operations/content/entity-revision'
import { removePostSearchIndex } from '@kobato/db/sqlite/operations/content/post-search'
import { replacePostTagLinks } from '@kobato/db/sqlite/operations/content/post-tag'
import {
  assertSlugAvailable,
  claimSlugForRestore,
  deleteSlugRegistryRow,
  renameSlugRegistryRow,
} from '@kobato/db/sqlite/operations/content/slug-registry'
import { ensureTagRows } from '@kobato/db/sqlite/operations/taxonomy/tag'

export interface RestoreEntityResult {
  restored: boolean
  meta: PostMetaRow | PageMetaRow | null
  slugConflict?: { occupantType: EntityType }
  slugStolen?: boolean
  publishedRevision: ContentRow | null
}

export function syncPostTagsInTx(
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

export function runEntitySlugUpdate<T>(
  db: Database,
  args: { entityType: EntityType; id: number; slug: string; slugChanged: boolean },
  write: (tx: DbExecutor) => T | null,
): T | null {
  return runInTransaction(db, (tx) => {
    if (args.slugChanged) {
      assertSlugAvailable(tx, args.entityType, args.slug, args.id)
    }
    const updated = write(tx)
    if (updated === null) {
      return null
    }
    if (args.slugChanged) {
      renameSlugRegistryRow(tx, args.entityType, args.id, args.slug)
    }
    return updated
  })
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
