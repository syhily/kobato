import type { Database } from '@kobato/db/sqlite/database'
import type { EntityType } from '@kobato/db/sqlite/target'

import { commentCountsByOwnerIds, metricsByOwnerIds } from '@kobato/db/sqlite/operations/engagement/like'
import { ensureMetricsBatch } from '@kobato/db/sqlite/operations/system/metric'

export interface AdminListEngagement {
  commentCount: number
  commentPublicId: string
}

export async function loadEngagementByOwnerIds(
  db: Database,
  entityType: EntityType,
  ownerIds: readonly number[],
): Promise<Map<number, AdminListEngagement>> {
  if (ownerIds.length === 0) {
    return new Map()
  }
  await ensureMetricsBatch(
    db,
    ownerIds.map((ownerId) => ({ type: entityType, ownerId })),
  )
  const [metrics, counts] = await Promise.all([
    metricsByOwnerIds(db, entityType, [...ownerIds]),
    commentCountsByOwnerIds(db, entityType, [...ownerIds]),
  ])
  const publicIdByOwner = new Map(metrics.map((m) => [m.ownerId, m.publicId]))
  const countByOwner = new Map(counts.map((c) => [c.ownerId, c.count]))
  return new Map(
    ownerIds.map((ownerId) => [
      ownerId,
      {
        commentCount: countByOwner.get(ownerId) ?? 0,
        commentPublicId: publicIdByOwner.get(ownerId) ?? '',
      },
    ]),
  )
}
