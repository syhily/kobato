import type { UpsertPageMetaInput } from '@kobato/api/contracts/admin/pages'

import type { PageMetaDraft } from '@/ui/pages/page-meta'

import { contentMetaPayloadFields } from '@/ui/editor-meta/build-content-meta-payload'

export function buildPageUpsertPayload({
  meta,
  id,
  publishedAt,
}: {
  meta: PageMetaDraft
  id?: string
  publishedAt?: string | null
}): UpsertPageMetaInput {
  return {
    ...(id !== undefined ? { id } : {}),
    ...contentMetaPayloadFields(meta),
    showFriends: meta.showFriends,
    ...(publishedAt !== undefined ? { publishedAt } : {}),
  }
}
