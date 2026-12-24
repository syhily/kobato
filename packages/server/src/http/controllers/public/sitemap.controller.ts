import { contentEtag } from '@kobato/api/floor/utils/etag'
import { sitemapContract } from '@kobato/api/rpc/public/sitemap'

import { through } from '../../../infra/cache/registry'
import { buildSitemapXml } from '../../../render/seo/sitemap'
import { implementPublic, rateLimitByIp } from '../../orpc-base'
import { resourceAnswer } from '../../pipelines/resource-read'

const impl = implementPublic(sitemapContract)

const SITEMAP_CONTENT_TYPE = 'application/xml; charset=utf-8'
const SITEMAP_CACHE_CONTROL = 'public, no-cache'

export const SITEMAP_REPRESENTATION = {
  contentType: SITEMAP_CONTENT_TYPE,
  cacheControl: SITEMAP_CACHE_CONTROL,
  contentLanguage: null,
} as const

const xml = impl.xml.use(rateLimitByIp('sitemap', 'resource')).handler(async ({ input, context }) => {
  const xmlBody = await through('sitemap', { settingsRevision: context.localization.revisions.sitemap }, () =>
    buildSitemapXml(context.db, context.settings),
  )
  return resourceAnswer(
    { ifNoneMatch: input.ifNoneMatch, etag: await contentEtag(xmlBody), body: () => xmlBody },
    SITEMAP_REPRESENTATION,
  )
})

export const sitemapRouter = impl.router({ xml })
