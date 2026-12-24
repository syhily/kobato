import type { DbExecutor } from '@kobato/db/sqlite/database'
import type { EntityType } from '@kobato/db/sqlite/target'

import { isUniqueConstraintError } from '@kobato/db/sqlite/errors'
import { metaTableFor, SlugOccupiedError } from '@kobato/db/sqlite/operations/content/entity-meta'
import { slugRegistry } from '@kobato/db/sqlite/schema/config'
import { and, eq } from 'drizzle-orm'

export function assertSlugAvailable(db: DbExecutor, entityType: EntityType, slug: string, ownEntityId?: number): void {
  const table = metaTableFor(entityType)
  const own = db.select({ id: table.id }).from(table).where(eq(table.slug, slug)).limit(1).all()[0]
  if (own !== undefined && own.id !== ownEntityId) {
    throw new SlugOccupiedError(slug, entityType)
  }
  const cross = db
    .select({ entityType: slugRegistry.entityType })
    .from(slugRegistry)
    .where(eq(slugRegistry.slug, slug))
    .limit(1)
    .all()[0]
  if (cross !== undefined && cross.entityType !== entityType) {
    throw new SlugOccupiedError(slug, cross.entityType)
  }
}

export function insertSlugRegistryRow(db: DbExecutor, entityType: EntityType, slug: string, entityId: number): void {
  db.insert(slugRegistry).values({ slug, entityType, entityId }).run()
}

export function renameSlugRegistryRow(db: DbExecutor, entityType: EntityType, entityId: number, slug: string): void {
  db.update(slugRegistry)
    .set({ slug })
    .where(and(eq(slugRegistry.entityType, entityType), eq(slugRegistry.entityId, entityId)))
    .run()
}

export function deleteSlugRegistryRow(db: DbExecutor, entityType: EntityType, entityId: number): void {
  db.delete(slugRegistry)
    .where(and(eq(slugRegistry.entityType, entityType), eq(slugRegistry.entityId, entityId)))
    .run()
}

export type SlugClaimOutcome =
  | { claimed: true }
  | { claimed: false; reason: 'occupied' | 'stolen'; occupantType?: EntityType }

export function claimSlugForRestore(
  db: DbExecutor,
  entityType: EntityType,
  slug: string,
  entityId: number,
): SlugClaimOutcome {
  const existing = db
    .select({ entityType: slugRegistry.entityType, entityId: slugRegistry.entityId })
    .from(slugRegistry)
    .where(eq(slugRegistry.slug, slug))
    .limit(1)
    .all()[0]
  if (existing !== undefined && !(existing.entityType === entityType && existing.entityId === entityId)) {
    return { claimed: false, reason: 'occupied', occupantType: existing.entityType }
  }
  try {
    insertSlugRegistryRow(db, entityType, slug, entityId)
    return { claimed: true }
  } catch (err) {
    if (!isUniqueConstraintError(err, 'slug_registry.slug')) {
      throw err
    }
    return { claimed: false, reason: 'stolen' }
  }
}
