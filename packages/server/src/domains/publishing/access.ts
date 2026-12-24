import type { PageMetaRow, PostMetaRow } from '@kobato/db/sqlite/types'
import type { Actor } from '@kobato/server/domains/identity/service'

import { hasAtLeast } from '@kobato/api/floor/auth/roles'
import { canEditPost } from '@kobato/server/domains/identity/service'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

export function assertOwnPostOr404(meta: PostMetaRow | null, actor: Actor): asserts meta is PostMetaRow {
  if (meta === null || !canEditPost(actor, meta)) {
    throw new DomainError('NOT_FOUND')
  }
}

export function assertPageOr404(meta: PageMetaRow | null): asserts meta is PageMetaRow {
  if (meta === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotFound', { entity: 'page' }))
  }
}

export function canPreviewPostDraft(actor: Actor, meta: { authorId: number | null }): boolean {
  return hasAtLeast(actor.role, 'author') && canEditPost(actor, meta)
}

export function canPreviewPageDraft(actor: Actor): boolean {
  return actor.role === 'admin'
}
