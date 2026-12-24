import type { AuditedSimpleEntity } from '@kobato/api/contracts/admin/audit'

const ENTITY_AUDIT_ACTIONS: {
  [E in AuditedSimpleEntity]: { created: `${E}_created`; updated: `${E}_updated`; deleted: `${E}_deleted` }
} = {
  tag: { created: 'tag_created', updated: 'tag_updated', deleted: 'tag_deleted' },
  friend: { created: 'friend_created', updated: 'friend_updated', deleted: 'friend_deleted' },
  category: { created: 'category_created', updated: 'category_updated', deleted: 'category_deleted' },
}

export function simpleEntityAuditActions(entity: AuditedSimpleEntity) {
  return ENTITY_AUDIT_ACTIONS[entity]
}
