import type { Database } from '@kobato/db/sqlite/database'
import type { EntityTarget } from '@kobato/db/sqlite/target'

import { findMetricByPublicId } from '@kobato/db/sqlite/operations/system/metric'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

export function toEntityTarget(type: string | null, ownerId: number | null): EntityTarget | null {
  if ((type !== 'post' && type !== 'page') || ownerId === null) {
    return null
  }
  return { type, ownerId }
}

export async function resolveEntityTargetByKey(db: Database, key: string): Promise<EntityTarget> {
  const row = await findMetricByPublicId(db, key)
  if (row?.type == null || row.ownerId == null) {
    throw new DomainError('NOT_FOUND', descriptorFor('comments.error.targetMissing'))
  }
  const target = toEntityTarget(row.type, row.ownerId)
  if (target === null) {
    throw new DomainError('BAD_REQUEST', descriptorFor('comments.error.targetTypeInvalid'))
  }
  return target
}

export async function findEntityTargetByKey(db: Database, key: string): Promise<EntityTarget | null> {
  const row = await findMetricByPublicId(db, key)
  if (row === null) {
    return null
  }
  return toEntityTarget(row.type, row.ownerId)
}
