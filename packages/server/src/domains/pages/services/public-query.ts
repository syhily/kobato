import type { Page } from '@kobato/api/floor/catalog/model'
import type { Database } from '@kobato/db/sqlite/database'

import { findPublicEntityMetaBySlug } from '@kobato/db/sqlite/operations/content/entity-meta'
import { findContentById } from '@kobato/db/sqlite/operations/content/entity-revision'
import {
  findLivePageBySlug as findLivePageBySlugOp,
  listSitemapPages as listSitemapPagesOp,
  type SitemapPageRow,
} from '@kobato/db/sqlite/operations/content/page'

import { isLive } from '../../content/schemas/live-gate'
import { hydrateImageRefs } from '../../images/services/enhance'
import { toCmsPage } from '../projection'

export function findPublicPageMetaBySlug(db: Database, slug: string) {
  return findPublicEntityMetaBySlug(db, 'page', slug)
}

export async function findLivePageBySlug(db: Database, slug: string): Promise<{ id: number; title: string } | null> {
  return findLivePageBySlugOp(db, slug)
}

export async function listSitemapPages(db: Database, now = new Date()): Promise<SitemapPageRow[]> {
  return listSitemapPagesOp(db, now)
}

async function hydratePageImages(db: Database, pages: Page[]): Promise<void> {
  await hydrateImageRefs(
    db,
    pages,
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
}

export async function findPageBySlug(db: Database, slug: string): Promise<Page | null> {
  const meta = findPublicPageMetaBySlug(db, slug)
  if (meta === null || !isLive(meta)) {
    return null
  }
  const revision = meta.publishedRevisionId === null ? null : findContentById(db, meta.publishedRevisionId)
  const page = toCmsPage(meta, revision)
  await hydratePageImages(db, [page])
  return page
}
