import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { AuditContext } from '@kobato/server/domains/audit/types'
import type { HandlerContext } from '@kobato/server/http/orpc-base'

import { contentListingsContract } from '@kobato/api/rpc/public/content'
import {
  countPublicPosts,
  getClientPostsWithMetadata,
  listClientPosts,
  listPublicPostCardsPaginated,
} from '@kobato/server/domains/posts/services/public-query'
import { findCategoryBySlug, listAllCategories } from '@kobato/server/domains/taxonomies/categories/services/query'
import { findTagBySlug } from '@kobato/server/domains/taxonomies/tags/service'
import { toListingPostCard } from '@kobato/server/floor/catalog/projection'
import { contentNotFound } from '@kobato/server/http/content-not-found'
import { implementPublic, resourceRateLimit } from '@kobato/server/http/orpc-base'
import { loadHomeData } from '@kobato/server/http/pipelines/home'
import { listingPipeline } from '@kobato/server/http/pipelines/listing'
import { servePublicRead } from '@kobato/server/http/pipelines/public-read'
import { searchPipeline } from '@kobato/server/http/pipelines/search'
import { LISTING_READ_CACHE, rpcReadCache } from '@kobato/server/http/rpc-cache'
import { listingCalendarDay, listingEtag, listingRepresentation } from '@kobato/server/infra/http/etag'

const impl = implementPublic(contentListingsContract)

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
  const verdict = await servePublicRead(
    context,
    input.ifNoneMatch,
    () =>
      rpcReadCache(context, 'listing', ['content.home', input.num ?? null], LISTING_READ_CACHE, () =>
        loadHomeData({
          db: context.db,
          session: context.session,
          num: input.num,
          locale: context.localization.locale,
          settings: context.settings,
          revision: context.localization.revisions.listing,
        }),
      ),
    (listing) => ({ etag: listingEtagFor(context, listing), target: null, value: listing }),
  )
  return verdict.kind === 'served' ? { kind: 'ok', etag: verdict.etag, listing: verdict.value } : verdict
})

const postsList = impl.postsList.handler(async ({ input, context }) => {
  const db = context.db

  const verdict = await servePublicRead(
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
  const verdict = await servePublicRead(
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

const categoriesList = impl.categoriesList.handler(async ({ input, context }) => {
  const verdict = await servePublicRead(
    context,
    input.ifNoneMatch,
    () =>
      rpcReadCache(context, 'listing', ['content.categories.list'], LISTING_READ_CACHE, async () => ({
        categories: await listAllCategories(context.db),
      })),
    (payload) => ({ etag: listingEtagFor(context, payload), target: null, value: payload }),
  )
  return verdict.kind === 'served' ? { kind: 'ok', etag: verdict.etag, payload: verdict.value } : verdict
})

const archives = impl.archives.use(resourceRateLimit).handler(async ({ input, context }) => {
  const verdict = await servePublicRead(
    context,
    input.ifNoneMatch,
    () =>
      rpcReadCache(context, 'listing', ['content.archives'], LISTING_READ_CACHE, async () => {
        const db = context.db
        const listingNowIso = new Date().toISOString()
        const rawPosts = await listClientPosts(db, { includeHidden: true, includeScheduled: false, limit: 10_000 })
        const posts = rawPosts.map(toListingPostCard)
        const resolvedPosts = await getClientPostsWithMetadata(db, posts, {
          likes: true,
          views: true,
          comments: false,
        })
        return { resolvedPosts, listingNowIso }
      }),
    (payload) => ({ etag: listingEtagFor(context, payload), target: null, value: payload }),
  )
  return verdict.kind === 'served' ? { kind: 'ok', etag: verdict.etag, payload: verdict.value } : verdict
})

export const contentListingsRouter = impl.router({
  home,
  postsList,
  search,
  categoriesList,
  archives,
})
