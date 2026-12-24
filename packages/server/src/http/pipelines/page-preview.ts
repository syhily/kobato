import type { ContentRedirectSignal } from '@kobato/api/contracts/public/content'
import type { DetailPageShell, DraftMarker, Page } from '@kobato/api/floor/catalog/model'
import type { Database } from '@kobato/db/sqlite/database'

import type { ViewerIdentity } from '../../domains/auth/rbac'

import { loadDraftPreviewBySlug } from '../../domains/content/lifecycle'
import { isLive } from '../../domains/content/schemas/live-gate'
import { pageLifecycleAdapter } from '../../domains/pages/descriptor'
import { findPageBySlug } from '../../domains/pages/services/public-query'
import { findPublicPostMetaBySlug } from '../../domains/posts/services/single'
import { toDetailPageShell } from '../../floor/catalog/projection'
import { contentNotFound } from '../content-not-found'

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
  const postMeta = findPublicPostMetaBySlug(db, slug)

  if (postMeta !== null && isLive(postMeta)) {
    return { kind: 'redirect', to: `/posts/${slug}`, status: 301 }
  }

  const page = await findPageBySlug(db, slug)

  const publishedPage = page ?? undefined

  let sourcePage = publishedPage
  let draftMarker: DraftMarker = null

  const needsDraftLookup = sourcePage === undefined || (wantsDraftPreview && publishedPage !== undefined)
  if (needsDraftLookup && viewer) {
    const draftPreview = await loadDraftPreviewBySlug(db, pageLifecycleAdapter, slug, viewer)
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
