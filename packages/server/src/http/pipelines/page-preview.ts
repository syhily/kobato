import type { ContentRedirectSignal } from '@kobato/api/contracts/public/content'
import type { DetailPageShell, DraftMarker, Page } from '@kobato/api/floor/catalog/model'
import type { Database } from '@kobato/db/sqlite/database'
import type { ViewerIdentity } from '@kobato/server/domains/auth/rbac'

import { findPublicEntityMetaBySlug } from '@kobato/db/sqlite/operations/content/entity-meta'
import { isLive } from '@kobato/server/domains/content/schemas/live-gate'
import { loadPageDraftPreview } from '@kobato/server/domains/pages/mutations'
import { findPageBySlug } from '@kobato/server/domains/pages/public-query'
import { toDetailPageShell } from '@kobato/server/floor/catalog/projection'
import { contentNotFound } from '@kobato/server/http/content-not-found'

export interface PagePreviewResult {
  page: DetailPageShell
  sourcePage: Page
  showFriends: boolean
  draftMarker: DraftMarker
}

export async function loadPagePreview({
  db,
  slug,
  wantsDraftPreview,
  viewer,
}: {
  db: Database
  slug: string
  wantsDraftPreview: boolean
  viewer: ViewerIdentity | null | undefined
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
  if (needsDraftLookup && viewer) {
    const draftPreview = await loadPageDraftPreview(db, slug, viewer ?? undefined)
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
