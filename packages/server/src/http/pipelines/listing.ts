import type { ContentRedirectSignal } from '@kobato/api/floor/catalog/content-signals'
import type { ListingExtraArgs, ListingPageLoaderData } from '@kobato/api/floor/catalog/listing'
import type { ListingPostCard } from '@kobato/api/floor/catalog/model'
import type { FeedLinkOptions } from '@kobato/api/floor/catalog/seo/meta'
import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'

import { isContentRedirectSignal } from '@kobato/api/floor/catalog/content-signals'
import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { getClientPostsWithMetadata } from '@kobato/server/domains/publishing/public-query'
import { listingOverflowSignal, parseListingPage } from '@kobato/server/http/pipelines/pagination'
import { listingSeo } from '@kobato/server/render/seo/listing-seo'

export interface ListingMetadataFlags {
  likes?: boolean
  views?: boolean
  comments?: boolean
}

const DEFAULT_LISTING_METADATA: Required<ListingMetadataFlags> = {
  likes: true,
  views: true,
  comments: false,
}

export type ListingSeoMode = 'always' | 'skip-on-first-page'

interface ListingPageRequest {
  pageNum: number
  limit: number
  offset: number
}

type ListingExtraSource<TExtra> =
  | { computeExtra: (args: ListingExtraArgs) => Promise<TExtra> | TExtra; extra?: never }
  | { computeExtra?: undefined; extra: TExtra }

type ListingPipelineOptions<TExtra> = ListingExtraSource<TExtra> & {
  rawNum: string | undefined
  totalPosts: number
  fetchPage: (request: ListingPageRequest) => Promise<ListingPostCard[]>
  rootPath: string
  title?: string
  description?: string
  locale: AppLocale
  settings: BlogSettingsBundle | null
  pageSize?: number
  mergeTailWhenLessThan?: number
  forceNoindex?: boolean
  metadata?: ListingMetadataFlags
  seoMode?: ListingSeoMode
  feedLinks?: FeedLinkOptions
  ogImageUrl?: string
  allowEmpty?: boolean
}

function calculateTotalPages(postCount: number, pageSize: number, mergeTailThreshold: number): number {
  const naturalTotalPage = Math.ceil(postCount / pageSize)
  if (mergeTailThreshold <= 0 || naturalTotalPage < 2) {
    return naturalTotalPage
  }
  const tailSize = postCount - (naturalTotalPage - 1) * pageSize
  if (tailSize < mergeTailThreshold) {
    return naturalTotalPage - 1
  }
  return naturalTotalPage
}

export async function listingPipeline<TExtra = undefined>(
  db: Database,
  options: ListingPipelineOptions<TExtra>,
): Promise<ListingPageLoaderData<TExtra> | ContentRedirectSignal> {
  const listingNowIso = new Date().toISOString()
  const {
    rawNum,
    totalPosts,
    fetchPage,
    rootPath,
    title,
    description,
    locale,
    settings,
    pageSize,
    mergeTailWhenLessThan,
    forceNoindex,
    metadata,
    seoMode = 'always',
    feedLinks,
    ogImageUrl,
    allowEmpty,
  } = options
  const parsedPage = parseListingPage(rawNum, rootPath)
  if (isContentRedirectSignal(parsedPage)) {
    return parsedPage
  }
  const pageNum = parsedPage
  const effectivePageSize = pageSize ?? requireBlogSettingsSection('content', settings).pagination.posts
  const totalPage = calculateTotalPages(totalPosts, effectivePageSize, mergeTailWhenLessThan ?? 0)

  const overflow = listingOverflowSignal(rawNum, pageNum, totalPage, rootPath, allowEmpty)
  if (overflow !== null) {
    return overflow
  }

  const currentPosts =
    totalPage === 0 || pageNum > totalPage
      ? []
      : await fetchPage({
          pageNum,
          limit: pageNum === totalPage ? totalPosts - (pageNum - 1) * effectivePageSize : effectivePageSize,
          offset: (pageNum - 1) * effectivePageSize,
        })

  const resolvedPosts = await getClientPostsWithMetadata(db, currentPosts, {
    ...DEFAULT_LISTING_METADATA,
    ...metadata,
  })

  const resolvedExtra: TExtra =
    options.computeExtra !== undefined
      ? await options.computeExtra({ resolvedPosts, pageNum, totalPage })
      : options.extra

  const seo =
    seoMode === 'skip-on-first-page' && pageNum === 1
      ? []
      : listingSeo({
          title,
          description,
          pageNum,
          totalPage,
          rootPath,
          locale,
          forceNoindex,
          feedLinks,
          ogImageUrl,
        })

  return {
    pageNum,
    totalPage,
    rootPath,
    resolvedPosts,
    title,
    description,
    seo,
    extra: resolvedExtra,
    listingNowIso,
  }
}
