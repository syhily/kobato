import type { UpsertPostMetaInput } from '@kobato/api/contracts/admin/posts'

import type { PostMetaDraft } from '@/ui/posts/post-meta'

import { contentMetaPayloadFields } from '@/ui/editor-meta/build-content-meta-payload'

export function buildPostUpsertPayload({
  meta,
  id,
  publishedAt,
}: {
  meta: PostMetaDraft
  id?: string
  publishedAt?: string | null
}): UpsertPostMetaInput {
  return {
    ...(id !== undefined ? { id } : {}),
    ...contentMetaPayloadFields(meta),
    visible: meta.visible,
    pinnedAt: meta.pinned ? new Date().toISOString() : null,
    categoryId: meta.categoryId === '' ? null : Number(meta.categoryId),
    tags: meta.tags,
    alias: meta.alias,
    ...(publishedAt !== undefined ? { publishedAt } : {}),
  }
}
