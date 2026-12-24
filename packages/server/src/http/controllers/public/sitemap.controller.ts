import { contentEtag } from '@kobato/api/floor/utils/etag'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { sitemapContract } from '@kobato/api/rpc/public/sitemap'
import { implementForAccess, rateLimitByIp } from '@kobato/server/http/orpc-base'
import { resourceAnswer } from '@kobato/server/http/pipelines/resource-read'
import { through } from '@kobato/server/infra/cache/registry'
import { buildSitemapXml } from '@kobato/server/render/seo/sitemap'

const cachedSitemapXmlSchema = verbatimStringSchema.trim()

const impl = implementForAccess(sitemapContract, 'public')

const SITEMAP_CONTENT_TYPE = 'application/xml; charset=utf-8'
const SITEMAP_CACHE_CONTROL = 'public, no-cache'

export const SITEMAP_REPRESENTATION = {
  contentType: SITEMAP_CONTENT_TYPE,
  cacheControl: SITEMAP_CACHE_CONTROL,
  contentLanguage: null,
} as const

const xml = impl.xml.use(rateLimitByIp('sitemap', 'resource')).handler(async ({ input, context }) => {
  const xmlBody = await through(
    'sitemap',
    { settingsRevision: context.localization.revisions.sitemap },
    cachedSitemapXmlSchema,
    () => buildSitemapXml(context.db, context.settings),
  )
  return resourceAnswer(
    { ifNoneMatch: input.ifNoneMatch, etag: await contentEtag(xmlBody), body: () => xmlBody },
    SITEMAP_REPRESENTATION,
  )
})

export const sitemapRouter = impl.router({ xml })
