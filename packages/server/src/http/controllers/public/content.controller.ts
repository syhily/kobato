import type {
  ContentRedirectSignal,
  DetailCriticalPayload,
  PageDetailPayload,
  PostDetailPayload,
} from '@kobato/api/contracts/public/content'
import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { EntityTarget } from '@kobato/db/sqlite/target'
import type { AuditContext } from '@kobato/server/domains/audit/types'
import type { HandlerContext } from '@kobato/server/http/request-context'

import {
  archivesPayloadSchema,
  categoriesListPayloadSchema,
  contentRedirectSignalSchema,
  homeListingPageLoaderDataSchema,
  isContentRedirectSignal,
  pageDetailPayloadSchema,
  postDetailPayloadSchema,
} from '@kobato/api/contracts/public/content'
import { listingPageLoaderDataSchema } from '@kobato/api/floor/catalog/schema'
import { uiMessagesForScope } from '@kobato/api/floor/i18n/catalog'
import { inklingLabelsFor } from '@kobato/api/floor/i18n/inkling-labels'
import { parseThemeCookie } from '@kobato/api/floor/settings/presentation'
import { idFromString } from '@kobato/api/floor/utils/id'
import { contentContract } from '@kobato/api/rpc/public/content'
import { countPublicPosts } from '@kobato/db/sqlite/operations/content/post'
import { findCategoryBySlug } from '@kobato/db/sqlite/operations/taxonomy/category'
import { findTagBySlug } from '@kobato/db/sqlite/operations/taxonomy/tag'
import { resolveMetricTarget } from '@kobato/server/domains/comments/services/shared'
import { resolveBodyHtml } from '@kobato/server/domains/content/services/body-html'
import { resolveFontsForRender } from '@kobato/server/domains/fonts/render'
import { listAllFriends } from '@kobato/server/domains/friends/service'
import { selectSidebarPosts } from '@kobato/server/domains/posts/featured'
import { getClientPostsWithMetadata, listPublicPostCardsPaginated } from '@kobato/server/domains/posts/public-query'
import { getInstallState } from '@kobato/server/domains/settings/install-gate'
import { redactSecretsFromBundle } from '@kobato/server/domains/settings/services/masks'
import { listAllCategories } from '@kobato/server/domains/taxonomies/categories/query'
import { getTagsByNames, listAllTags } from '@kobato/server/domains/taxonomies/tags/service'
import { requireSettingsSection } from '@kobato/server/floor/settings/snapshot'
import { contentNotFound } from '@kobato/server/http/content-not-found'
import { implementPublic, resourceRateLimit } from '@kobato/server/http/orpc-base'
import { loadDetailPageCritical, loadCommentsAndItems } from '@kobato/server/http/pipelines/comments'
import { loadHomeData } from '@kobato/server/http/pipelines/home'
import { listingPipeline } from '@kobato/server/http/pipelines/listing'
import { loadPagePreview } from '@kobato/server/http/pipelines/page-preview'
import { loadPostPreview } from '@kobato/server/http/pipelines/post-detail'
import { servePublicDetailRead, servePublicRead } from '@kobato/server/http/pipelines/public-read'
import { searchPipeline } from '@kobato/server/http/pipelines/search'
import { selectSidebarTags, sidebarSelection } from '@kobato/server/http/pipelines/sidebar-select'
import { DETAIL_READ_CACHE, rpcReadCache, LISTING_READ_CACHE } from '@kobato/server/http/rpc-cache'
import {
  pageEtag,
  postEtag,
  representationFromLocalization,
  listingCalendarDay,
  listingEtag,
  listingRepresentation,
} from '@kobato/server/infra/http/etag'
import { verifiedFrontendBootstrap } from '@kobato/server/infra/trace/frontend-gate'
import z from 'zod'

const zodSchema1 = z.union([homeListingPageLoaderDataSchema, contentRedirectSignalSchema])
const zodSchema2 = z.union([listingPageLoaderDataSchema, contentRedirectSignalSchema])
const zodSchema3 = z.union([
  z.object({
    etag: z.string().trim().nullable(),
    target: z.object({ type: z.enum(['post', 'page']), ownerId: z.int() }),
    payload: postDetailPayloadSchema,
  }),
  contentRedirectSignalSchema,
])
const zodSchema4 = z.union([
  z.object({
    etag: z.string().trim().nullable(),
    target: z.object({ type: z.enum(['post', 'page']), ownerId: z.int() }),
    payload: pageDetailPayloadSchema,
  }),
  contentRedirectSignalSchema,
])

const impl = implementPublic(contentContract)

function projectSettingsForDocument(bundle: BlogSettingsBundle): BlogSettingsBundle {
  return { ...redactSecretsFromBundle(bundle), observability: null }
}

const bootstrap = impl.bootstrap.handler(async ({ input, context }) => {
  const role = context.viewer?.role ?? null
  const csrfToken = context.session.get('csrfToken')
  if (typeof csrfToken !== 'string') {
    throw new TypeError('CSRF token missing from session — session middleware must run before root loader')
  }
  const currentUser =
    context.viewer && role
      ? { id: context.viewer.id, name: context.viewer.name, email: context.viewer.email, role }
      : null

  const rawBundle = context.settings
  const blogSettings = rawBundle ? projectSettingsForDocument(rawBundle) : null

  const fonts = blogSettings?.fonts ? await resolveFontsForRender(context.db, blogSettings.fonts, true) : null

  const theme = parseThemeCookie(context.requestFacts.cookie)

  const { locale, revision } = context.localization
  const scope = input.scope
  const i18n = {
    locale,
    revision,
    messages: uiMessagesForScope(locale, scope),
    ...(scope === 'workspace' && context.viewer !== null ? { inklingLabels: inklingLabelsFor(locale) } : {}),
  }

  return {
    admin: role === 'admin',
    currentUser,
    blogSettings,
    fonts,
    theme,
    csrfToken,
    rum: verifiedFrontendBootstrap(),
    installState: await getInstallState(context.db),
    i18n,
  }
})

function listingEtagFor(context: HandlerContext, payload: unknown): string {
  const localization = context.localization
  return listingEtag({
    representation: listingRepresentation(localization),
    payload,
    calendarDay: listingCalendarDay(payload, localization),
  })
}

async function scopedPostsListing({
  db,
  num,
  filters,
  rootPath,
  title,
  description,
  locale,
  settings,
  ogImageUrl,
}: {
  db: Database
  num: string | undefined
  filters: { includeHidden: boolean; includeScheduled: boolean; tag?: string; categoryId?: number }
  rootPath: string
  title: string
  description?: string
  locale: AppLocale
  settings: BlogSettingsBundle | null
  ogImageUrl?: string
}) {
  return listingPipeline(db, {
    rawNum: num,
    totalPosts: await countPublicPosts(db, filters),
    fetchPage: ({ pageNum, limit, offset }) => listPublicPostCardsPaginated(db, pageNum, limit, { ...filters, offset }),
    rootPath,
    metadata: { likes: true, views: true, comments: false },
    title,
    description,
    locale,
    settings,
    ogImageUrl,
    extra: undefined,
  })
}

const home = impl.home.handler(async ({ input, context }) => {
  const verdict = await servePublicDetailRead(
    context,
    input.ifNoneMatch,
    () =>
      rpcReadCache(
        context,
        'listing',
        ['content.home', input.num ?? null],
        LISTING_READ_CACHE,
        () =>
          loadHomeData({
            db: context.db,
            session: context.session,
            num: input.num,
            locale: context.localization.locale,
            settings: context.settings,
            revision: context.localization.revisions.listing,
          }),
        zodSchema1,
      ),
    (listing) => ({ etag: listingEtagFor(context, listing), target: null, value: listing }),
  )
  return verdict.kind === 'served' ? { kind: 'ok', etag: verdict.etag, listing: verdict.value } : verdict
})

const postsList = impl.posts.list.handler(async ({ input, context }) => {
  const db = context.db

  const verdict = await servePublicDetailRead(
    context,
    input.ifNoneMatch,
    () =>
      rpcReadCache(
        context,
        'listing',
        ['content.posts.list', input.scope.type, input.scope.slug, input.num ?? null],
        LISTING_READ_CACHE,
        async () => {
          if (input.scope.type === 'tag') {
            const tag = await findTagBySlug(db, input.scope.slug)
            if (!tag) {
              contentNotFound()
            }

            return scopedPostsListing({
              db,
              num: input.num,
              filters: { includeHidden: true, includeScheduled: false, tag: tag.name },
              rootPath: `/tags/${tag.slug}`,
              title: tag.name,
              locale: context.localization.locale,
              settings: context.settings,
              ogImageUrl: tag.ogImage || undefined,
            })
          }

          const category = await findCategoryBySlug(db, input.scope.slug)
          if (!category) {
            contentNotFound()
          }

          return scopedPostsListing({
            db,
            num: input.num,
            filters: { includeHidden: true, includeScheduled: false, categoryId: category.id },
            rootPath: `/cats/${category.slug}`,
            title: category.name,
            description: category.description,
            locale: context.localization.locale,
            settings: context.settings,
            ogImageUrl: category.og ?? `/images/og/cats/${category.slug}.png`,
          })
        },
        zodSchema2,
      ),
    (listing) => ({ etag: listingEtagFor(context, listing), target: null, value: listing }),
  )
  return verdict.kind === 'served' ? { kind: 'ok', etag: verdict.etag, listing: verdict.value } : verdict
})

const search = impl.use(resourceRateLimit).search.handler(async ({ input, context }) => {
  const auditContext: AuditContext = {
    viewer: context.viewer,
    clientAddress: context.clientAddress,
    requestFacts: context.requestFacts,
  }
  const verdict = await servePublicDetailRead(
    context,
    input.ifNoneMatch,
    () =>
      searchPipeline(context.db, {
        keyword: input.keyword,
        num: input.num,
        locale: context.localization.locale,
        settings: context.settings,
        auditContext,
      }),
    (listing) => ({ etag: listingEtagFor(context, listing), target: null, value: listing }),
  )
  return verdict.kind === 'served' ? { kind: 'ok', etag: verdict.etag, listing: verdict.value } : verdict
})

const categoriesList = impl.categories.list.handler(async ({ input, context }) => {
  const verdict = await servePublicRead(
    context,
    input.ifNoneMatch,
    () =>
      rpcReadCache(
        context,
        'listing',
        ['content.categories.list'],
        LISTING_READ_CACHE,
        async () => ({
          categories: await listAllCategories(context.db),
        }),
        categoriesListPayloadSchema,
      ),
    (payload) => ({ etag: listingEtagFor(context, payload), target: null, value: payload }),
  )
  return verdict.kind === 'served' ? { kind: 'ok', etag: verdict.etag, payload: verdict.value } : verdict
})

const archives = impl.archives.use(resourceRateLimit).handler(async ({ input, context }) => {
  const verdict = await servePublicRead(
    context,
    input.ifNoneMatch,
    () =>
      rpcReadCache(
        context,
        'listing',
        ['content.archives'],
        LISTING_READ_CACHE,
        async () => {
          const db = context.db
          const listingNowIso = new Date().toISOString()
          const posts = await listPublicPostCardsPaginated(db, 1, 10_000, {
            includeHidden: true,
            includeScheduled: false,
          })
          const resolvedPosts = await getClientPostsWithMetadata(db, posts, {
            likes: true,
            views: true,
            comments: false,
          })
          return { resolvedPosts, listingNowIso }
        },
        archivesPayloadSchema,
      ),
    (payload) => ({ etag: listingEtagFor(context, payload), target: null, value: payload }),
  )
  return verdict.kind === 'served' ? { kind: 'ok', etag: verdict.etag, payload: verdict.value } : verdict
})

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

const postBySlug = impl.posts.bySlug.handler(async ({ input, context }) => {
  const verdict = await servePublicDetailRead(
    context,
    input.ifNoneMatch,
    () =>
      rpcReadCache(
        context,
        'detail',
        ['content.posts.bySlug', input.slug],
        DETAIL_READ_CACHE,
        () => loadPostDetailEntry(context, input.slug),
        zodSchema3,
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

const pageBySlug = impl.pages.bySlug.handler(async ({ input, context }) => {
  const verdict = await servePublicDetailRead(
    context,
    input.ifNoneMatch,
    () =>
      rpcReadCache(
        context,
        'detail',
        ['content.pages.bySlug', input.slug, input.draft ?? false],
        DETAIL_READ_CACHE,
        () => loadPageDetailEntry(context, input.slug, input.draft === true),
        zodSchema4,
      ),
    (entry) => ({ etag: entry.etag, target: entry.target, value: entry.payload }),
  )
  return verdict.kind === 'served' ? { kind: 'ok', etag: verdict.etag, payload: verdict.value } : verdict
})

const commentsByKey = impl.comments.byKey.handler(async ({ input, context }) => {
  const target = await resolveMetricTarget(context.db, input.pageKey)
  return loadCommentsAndItems(context.db, context.session, target)
})

export const publicContentRouter = impl.router({
  bootstrap,
  home,
  posts: { list: postsList, bySlug: postBySlug },
  pages: { bySlug: pageBySlug },
  comments: { byKey: commentsByKey },
  search,
  categories: { list: categoriesList },
  archives,
})
