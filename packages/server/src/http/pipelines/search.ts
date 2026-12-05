import type { ContentRedirectSignal } from '@kobato/api/contracts/public/content'
import type { ListingPageLoaderData } from '@kobato/api/floor/catalog/listing'
import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { AuditContext } from '@kobato/server/domains/audit/types'

import { SEARCH_KEYWORD_MAX_LENGTH, isContentRedirectSignal } from '@kobato/api/contracts/public/content'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/services/record'
import { searchRootPath } from '@kobato/server/domains/content/urls'
import { getClientPostsWithMetadata, getPostsBySlugs } from '@kobato/server/domains/posts/services/public-query'
import { searchPostOptions, searchPosts } from '@kobato/server/domains/posts/services/search-query'
import { toClientPost, toListingPostCard } from '@kobato/server/floor/catalog/projection'
import { requireSettingsSection } from '@kobato/server/floor/settings/snapshot'
import { listingOverflowSignal, parseListingPage } from '@kobato/server/http/pipelines/pagination'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import { listingSeo } from '@kobato/server/render/seo/listing-seo'

export interface SearchPipelineOptions {
  keyword: string | undefined
  num: string | undefined
  locale: AppLocale
  settings: BlogSettingsBundle | null
  forceNoindex?: boolean
  auditContext?: AuditContext
}
export async function searchPipeline(
  db: Database,
  { keyword, num, locale, settings, forceNoindex = true, auditContext }: SearchPipelineOptions,
): Promise<ListingPageLoaderData | ContentRedirectSignal> {
  const listingNowIso = new Date().toISOString()
  const query = keyword?.trim() ?? ''
  if (query === '') {
    return { kind: 'redirect', to: '/', status: 302 }
  }
  const rootPath = searchRootPath(query)
  const parsedPage = parseListingPage(num, rootPath)
  if (isContentRedirectSignal(parsedPage)) {
    return parsedPage
  }
  const pageNum = parsedPage
  const pageSize = requireSettingsSection('content', settings).pagination.search
  const { hits, page, totalPages } = await searchPosts(db, query, pageSize, (pageNum - 1) * pageSize)
  if (auditContext !== undefined && query.length > 0 && query.length <= SEARCH_KEYWORD_MAX_LENGTH) {
    recordAuditEventFromContext(auditContext, {
      action: 'search',
      resourceType: 'search',
      details: { keyword: query, resultCount: hits.length },
    })
  }
  if (num !== undefined) {
    if (totalPages === 0) {
      return { kind: 'redirect', to: '/', status: 302 }
    }
    const overflow = listingOverflowSignal(num, pageNum, totalPages, rootPath, true)
    if (overflow !== null) {
      return overflow
    }
  }
  const hitPosts = await getPostsBySlugs(db, hits, searchPostOptions())
  const posts = hitPosts.map((p) => toListingPostCard(toClientPost(p)))
  const resolvedPosts = await getClientPostsWithMetadata(db, posts, {
    likes: true,
    views: true,
    comments: false,
  })
  const title = createServerTranslator(locale).format('public.search.resultTitle', { query })
  const seo = listingSeo({
    title,
    pageNum: page,
    totalPage: totalPages,
    rootPath,
    locale,
    forceNoindex,
  })
  return {
    pageNum: page,
    totalPage: totalPages,
    rootPath,
    resolvedPosts,
    title,
    seo,
    extra: undefined,
    listingNowIso,
  }
}
