import type { ContentRedirectSignal } from '@kobato/api/floor/catalog/content-signals'
import type { DetailPageShell, DraftMarker, Page } from '@kobato/api/floor/catalog/model'
import type { Database } from '@kobato/db/sqlite/database'
import type { Actor } from '@kobato/server/domains/identity/types'

import { findPublicEntityMetaBySlug } from '@kobato/db/sqlite/operations/content/entity-meta'
import { isLive } from '@kobato/server/domains/publishing/live-gate'
import { loadEntityDraftPreview } from '@kobato/server/domains/publishing/mutations'
import { findPageBySlug } from '@kobato/server/domains/publishing/public-query'
import { toDetailPageShell } from '@kobato/server/floor/catalog/projection'
import { contentNotFound } from '@kobato/server/http/content-not-found'

interface PagePreviewResult {
  page: DetailPageShell
  sourcePage: Page
  showFriends: boolean
  draftMarker: DraftMarker
}

export async function loadPagePreview({
  db,
  slug,
  wantsDraftPreview,
  actor,
}: {
  db: Database
  slug: string
  wantsDraftPreview: boolean
  actor: Actor | null
}): Promise<PagePreviewResult | ContentRedirectSignal> {
  const postMeta = findPublicEntityMetaBySlug(db, 'post', slug)

  if (postMeta !== null && isLive(postMeta)) {
    return { kind: 'redirect', to: `/posts/${slug}`, status: 301 }
  }

  const page = await findPageBySlug(db, slug)

  const publishedPage = page ?? undefined

  let sourcePage = publishedPage
  let draftMarker: DraftMarker = null

  const needsDraftLookup = sourcePage === undefined || (wantsDraftPreview && publishedPage !== undefined)
  if (needsDraftLookup && actor !== null) {
    const draftPreview = await loadEntityDraftPreview(db, 'page', slug, actor)
    if (draftPreview !== null) {
      if (sourcePage === undefined) {
        sourcePage = draftPreview.preview
        draftMarker = 'draft'
      } else if (wantsDraftPreview) {
        if (draftPreview.hasNewerDraft) {
          sourcePage = draftPreview.preview
          draftMarker = 'unpublished-draft'
        } else {
          draftMarker = 'published-draft'
        }
      }
    }
  }

  if (sourcePage === undefined) {
    contentNotFound()
  }

  const pageProjection = toDetailPageShell(sourcePage)

  return {
    page: pageProjection,
    sourcePage,
    showFriends: sourcePage.showFriends,
    draftMarker,
  }
}
