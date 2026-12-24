import type {
  ContentRedirectSignal,
  DetailCriticalPayload,
  PageDetailPayload,
  PostDetailPayload,
} from '@kobato/api/contracts/public/content'
import type { EntityTarget } from '@kobato/db/sqlite/target'

import { isContentRedirectSignal } from '@kobato/api/contracts/public/content'
import { idFromString } from '@kobato/api/floor/utils/id'
import { contentDetailContract } from '@kobato/api/rpc/public/content'

import type { HandlerContext } from '../../request-context'

import { resolveBodyHtml } from '../../../domains/content/services/body-html'
import { listAllFriends } from '../../../domains/friends/service'
import { selectSidebarPosts } from '../../../domains/posts/services/featured'
import { getTagsByNames, listAllTags } from '../../../domains/taxonomies/tags/service'
import { requireSettingsSection } from '../../../floor/settings/snapshot'
import { pageEtag, postEtag, representationFromLocalization } from '../../../infra/http/etag'
import { implementPublic } from '../../orpc-base'
import { loadDetailPageCritical } from '../../pipelines/comments'
import { loadPagePreview } from '../../pipelines/page-preview'
import { loadPostPreview } from '../../pipelines/post-detail'
import { servePublicRead } from '../../pipelines/public-read'
import { selectSidebarTags, sidebarSelection } from '../../pipelines/sidebar-select'
import { DETAIL_READ_CACHE, rpcReadCache } from '../../rpc-cache'

const impl = implementPublic(contentDetailContract)

interface CachedDetailEntry<T> {
  etag: string | null
  payload: T
  target: EntityTarget
}

function loadDetailCritical(context: HandlerContext, target: EntityTarget): Promise<DetailCriticalPayload> {
  return loadDetailPageCritical(context.db, context.session, target, context.settings)
}

async function loadPostDetailEntry(
  context: HandlerContext,
  slug: string,
): Promise<ContentRedirectSignal | CachedDetailEntry<PostDetailPayload>> {
  const db = context.db

  const preview = await loadPostPreview({
    db,
    slug,
    viewer: context.viewer,
  })
  if (isContentRedirectSignal(preview)) {
    return preview
  }

  const target: EntityTarget = { type: 'post', ownerId: idFromString(preview.post.id) }

  const sidebar = sidebarSelection({
    settings: requireSettingsSection('sidebar', context.settings),
    scope: `post:${preview.sourcePost.id}`,
    now: new Date(),
    localization: context.localization,
  })

  const [visibleTags, bodyHtml, sidebarTags, sidebarPosts, critical] = await Promise.all([
    getTagsByNames(db, preview.post.tags),
    resolveBodyHtml(preview.sourcePost),
    listAllTags(db).then((tags) => selectSidebarTags(tags, sidebar)),
    selectSidebarPosts(db, sidebar),
    loadDetailCritical(context, target),
  ])

  const payload: PostDetailPayload = {
    post: preview.post,
    bodyHtml,
    visibleTags,
    sidebarPosts,
    tags: sidebarTags,
    draftMarker: preview.draftMarker,
    critical,
  }

  const etag =
    preview.draftMarker === null
      ? postEtag({
          id: preview.sourcePost.id,
          publishedRevisionId: preview.sourcePost.publishedRevisionId,
          publishedAt: preview.sourcePost.updated,
          representation: representationFromLocalization(context.localization),
          payload,
        })
      : null

  return { etag, payload, target }
}

const postBySlug = impl.postBySlug.handler(async ({ input, context }) => {
  const verdict = await servePublicRead(
    context,
    input.ifNoneMatch,
    () =>
      rpcReadCache(context, 'detail', ['content.posts.bySlug', input.slug], DETAIL_READ_CACHE, () =>
        loadPostDetailEntry(context, input.slug),
      ),
    (entry) => ({ etag: entry.etag, target: entry.target, value: entry.payload }),
  )
  return verdict.kind === 'served' ? { kind: 'ok', etag: verdict.etag, payload: verdict.value } : verdict
})

async function loadPageDetailEntry(
  context: HandlerContext,
  slug: string,
  wantsDraftPreview: boolean,
): Promise<ContentRedirectSignal | CachedDetailEntry<PageDetailPayload>> {
  const db = context.db

  const preview = await loadPagePreview({
    db,
    slug,
    wantsDraftPreview,
    viewer: context.viewer,
  })
  if (isContentRedirectSignal(preview)) {
    return preview
  }

  const target: EntityTarget = { type: 'page', ownerId: idFromString(preview.page.id) }

  const [friends, bodyHtml, critical] = await Promise.all([
    preview.showFriends ? listAllFriends(db) : [],
    resolveBodyHtml(preview.sourcePage),
    loadDetailCritical(context, target),
  ])

  const payload: PageDetailPayload = {
    page: preview.page,
    bodyHtml,
    friends,
    showFriends: preview.showFriends,
    draftMarker: preview.draftMarker,
    critical,
  }

  const etag =
    preview.draftMarker === null
      ? pageEtag({
          id: preview.sourcePage.id,
          publishedRevisionId: preview.sourcePage.publishedRevisionId,
          publishedAt: preview.sourcePage.updated,
          representation: representationFromLocalization(context.localization),
          payload,
        })
      : null

  return { etag, payload, target }
}

const pageBySlug = impl.pageBySlug.handler(async ({ input, context }) => {
  const verdict = await servePublicRead(
    context,
    input.ifNoneMatch,
    () =>
      rpcReadCache(
        context,
        'detail',
        ['content.pages.bySlug', input.slug, input.draft ?? false],
        DETAIL_READ_CACHE,
        () => loadPageDetailEntry(context, input.slug, input.draft === true),
      ),
    (entry) => ({ etag: entry.etag, target: entry.target, value: entry.payload }),
  )
  return verdict.kind === 'served' ? { kind: 'ok', etag: verdict.etag, payload: verdict.value } : verdict
})

export const contentDetailRouter = impl.router({
  postBySlug,
  pageBySlug,
})
