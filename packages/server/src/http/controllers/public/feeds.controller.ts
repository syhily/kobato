import type { FeedOutput } from '@kobato/api/contracts/public/feeds'
import type { HandlerContext } from '@kobato/server/http/request-context'

import { contentEtag } from '@kobato/api/floor/utils/etag'
import { feedsContract } from '@kobato/api/rpc/public/feeds'
import { resolveCategoryBySlugOrName } from '@kobato/server/domains/taxonomies/categories/query'
import { resolveTagBySlugOrName } from '@kobato/server/domains/taxonomies/tags/service'
import { contentNotFound } from '@kobato/server/http/content-not-found'
import { implementForAccess, rateLimitByIp } from '@kobato/server/http/orpc-base'
import { resourceAnswer } from '@kobato/server/http/pipelines/resource-read'
import { APP_VERSION } from '@kobato/server/infra/app-identity'
import { through } from '@kobato/server/infra/cache/registry'
import { generateFeeds } from '@kobato/server/render/feed/generator'
import z from 'zod'

const cachedFeedPairSchema = z.object({ rss: z.string().trim(), atom: z.string().trim() })

const impl = implementForAccess(feedsContract, 'public')

const CONTENT_TYPES = {
  rss: 'application/xml; charset=utf-8',
  atom: 'application/atom+xml; charset=utf-8',
} as const

const FEED_CACHE_CONTROL = 'public, no-cache'

interface FeedScope {
  category?: string
  tag?: string
}

function cacheKeyFor(scope: FeedScope): string {
  if (scope.category !== undefined) {
    return `cat:${scope.category}`
  }
  if (scope.tag !== undefined) {
    return `tag:${scope.tag}`
  }
  return 'all'
}

async function feedAnswer(
  context: HandlerContext,
  kind: keyof typeof CONTENT_TYPES,
  scope: FeedScope,
  ifNoneMatch: string | undefined,
): Promise<FeedOutput> {
  const { db, settings, localization } = context
  const { locale, revisions } = localization
  if (scope.category !== undefined && (await resolveCategoryBySlugOrName(db, scope.category)) === null) {
    contentNotFound()
  }
  if (scope.tag !== undefined && (await resolveTagBySlugOrName(db, scope.tag)) === null) {
    contentNotFound()
  }
  const feed = await through(
    'feed',
    { scope: cacheKeyFor(scope), locale, version: APP_VERSION, settingsRevision: revisions.feed },
    cachedFeedPairSchema,
    () => generateFeeds(db, { ...scope, locale, settings }),
  )
  const body = kind === 'rss' ? feed.rss : feed.atom
  return resourceAnswer(
    { ifNoneMatch, etag: await contentEtag(body), body: () => body },
    { contentType: CONTENT_TYPES[kind], cacheControl: FEED_CACHE_CONTROL, contentLanguage: locale },
  )
}

const feedRateLimit = rateLimitByIp('feed', 'resource')

const rss = impl.rss
  .use(feedRateLimit)
  .handler(async ({ input, context }) =>
    feedAnswer(context, 'rss', { category: input.category, tag: input.tag }, input.ifNoneMatch),
  )

const atom = impl.atom
  .use(feedRateLimit)
  .handler(async ({ input, context }) =>
    feedAnswer(context, 'atom', { category: input.category, tag: input.tag }, input.ifNoneMatch),
  )

export const feedsRouter = impl.router({ rss, atom })
