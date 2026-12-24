import type { Page } from '@kobato/api/floor/catalog/model'
import type { Database } from '@kobato/db/sqlite/database'

import { findPublicEntityMetaBySlug } from '@kobato/db/sqlite/operations/content/entity-meta'
import { findContentById } from '@kobato/db/sqlite/operations/content/entity-revision'
import { isLive } from '@kobato/server/domains/content/schemas/live-gate'
import { hydrateImageRefs } from '@kobato/server/domains/images/enhance'
import { toCmsPage } from '@kobato/server/domains/pages/projection'

export async function findPageBySlug(db: Database, slug: string): Promise<Page | null> {
  const meta = findPublicEntityMetaBySlug(db, 'page', slug)
  if (meta === null || !isLive(meta)) {
    return null
  }
  const revision = meta.publishedRevisionId === null ? null : findContentById(db, meta.publishedRevisionId)
  const page = toCmsPage(meta, revision)
  await hydrateImageRefs(
    db,
    [page],
    (p) => p.cover,
    (p, lookup) => {
      p.coverThumbhash = lookup?.thumbhash
      p.coverWidth = lookup?.width
      p.coverHeight = lookup?.height
      if (lookup?.publicUrl != null) {
        p.cover = lookup.publicUrl
      }
    },
  )
  return page
}
