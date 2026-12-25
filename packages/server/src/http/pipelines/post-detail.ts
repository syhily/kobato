import type { ContentRedirectSignal } from '@kobato/api/floor/catalog/content-signals'
import type { DetailPostShell, DraftMarker, Post } from '@kobato/api/floor/catalog/model'
import type { Database } from '@kobato/db/sqlite/database'
import type { Actor } from '@kobato/server/domains/identity/types'

import { canonicalPostPath } from '@kobato/server/domains/publishing/model'
import { loadEntityDraftPreview } from '@kobato/server/domains/publishing/mutations'
import { findPostBySlug } from '@kobato/server/domains/publishing/public-query'
import { toClientPost, toDetailPostShell } from '@kobato/server/floor/catalog/projection'
import { contentNotFound } from '@kobato/server/http/content-not-found'

interface PostPreviewResult {
  sourcePost: Post
  post: DetailPostShell
  draftMarker: DraftMarker
}

export async function loadPostPreview({
  db,
  slug,
  actor,
}: {
  db: Database
  slug: string
  actor: Actor | null
}): Promise<PostPreviewResult | ContentRedirectSignal> {
  let sourcePost = (await findPostBySlug(db, slug)) ?? undefined
  let draftMarker: DraftMarker = null

  if (sourcePost === undefined && actor !== null) {
    const preview = await loadEntityDraftPreview(db, 'post', slug, actor)
    if (preview !== null) {
      sourcePost = preview.preview
      draftMarker = 'draft'
    }
  }

  if (sourcePost === undefined) {
    contentNotFound()
  }

  const clientPost = toClientPost(sourcePost)
  const canonical = canonicalPostPath(slug, clientPost.slug)
  if (canonical !== undefined) {
    return { kind: 'redirect', to: canonical, status: 301 }
  }

  return { sourcePost, post: toDetailPostShell(clientPost), draftMarker }
}
