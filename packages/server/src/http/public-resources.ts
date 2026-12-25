import type { RateLimitBucket, RateLimitSettings } from '@kobato/api/floor/settings/types'
import type { Env } from '@kobato/server/http/hono-env'
import type { HandlerContext } from '@kobato/server/http/request-context'
import type { MiddlewareHandler } from 'hono'

import { METING_SOURCES } from '@kobato/api/contracts/admin/music'
import { EMBEDDED_FONT_ROUTE_PREFIX, parseAssetUrlPath, STORAGE_ROUTE_PREFIX } from '@kobato/api/floor/assets/asset-url'
import { BRANDING_ASSET_PATHS, isBrandingAssetPath } from '@kobato/api/floor/assets/resource-routes'
import { hasAtLeast } from '@kobato/api/floor/auth/roles'
import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { brandingVersionSuffix } from '@kobato/api/floor/settings/presentation'
import { PUBLIC_REVALIDATED_CACHE_CONTROL, contentEtag, etagHeaderMatches } from '@kobato/api/floor/utils/etag'
import { joinUrl } from '@kobato/api/floor/utils/urls'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { findPublicEntityMetaBySlug } from '@kobato/db/sqlite/operations/content/entity-meta'
import { findCategoryBySlug } from '@kobato/db/sqlite/operations/taxonomy/category'
import { defaultAvatarPath, resolveAvatarSize, serveAvatar } from '@kobato/server/domains/engagement/comments/avatar'
import { resolveSiteAsset } from '@kobato/server/domains/media/branding/routes'
import { resolveImageVariant } from '@kobato/server/domains/media/storage/image-variant'
import { lookupStoredLocalObject, openStoredLocalObject } from '@kobato/server/domains/media/storage/local-object'
import { s3StorageRedirect } from '@kobato/server/domains/media/storage/redirect'
import { parseTransformRequest } from '@kobato/server/domains/media/storage/transform-request'
import { proxyMusicAsset } from '@kobato/server/domains/music/query'
import { isLive } from '@kobato/server/domains/publishing/live-gate'
import { hydrateBlogSettings } from '@kobato/server/domains/settings/service'
import { resolveCategoryBySlugOrName } from '@kobato/server/domains/taxonomies/categories/query'
import { resolveTagBySlugOrName } from '@kobato/server/domains/taxonomies/tags/service'
import { httpStatusOf } from '@kobato/server/http/errors'
import { APP_VERSION } from '@kobato/server/infra/app-identity'
import { through } from '@kobato/server/infra/cache/registry'
import { DomainError, descriptorFor, isKnownError, toWireError } from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import { rateLimitIpKey, rateLimitKey } from '@kobato/server/infra/rate-limit'
import { DEFAULT_PUBLIC_CACHE_CONTROL, contentTypeForKey } from '@kobato/server/infra/storage/key-policy'
import { renderCalendar } from '@kobato/server/render/calendar/render'
import { generateFeeds } from '@kobato/server/render/feed/generator'
import { drawOpenGraph } from '@kobato/server/render/og/render'
import { buildSitemapXml } from '@kobato/server/render/seo/sitemap'
import { format, isValid, parse } from 'date-fns'
import { Hono } from 'hono'
import z from 'zod'

const cachedFeedPairSchema = z.object({ rss: z.string().trim(), atom: z.string().trim() })
const cachedSitemapXmlSchema = verbatimStringSchema
// oxlint-disable-next-line zod/no-dynamic-schema-value -- Buffer is a Node platform global
const renderedImageBufferSchema = z.instanceof(Buffer)
const musicProxySourceSchema = z.enum(METING_SOURCES)

const OG_CACHE_CONTROL = 'public, max-age=3600'
const CALENDAR_CACHE_CONTROL = 'public, no-cache'
const PNG_CONTENT_TYPE = 'image/png'
const AVATAR_CACHE_CONTROL = 'public, max-age=604800'
const FEED_CACHE_CONTROL = 'public, no-cache'
const SITEMAP_CACHE_CONTROL = 'public, no-cache'
const TRANSFORM_FAILURE_CACHE_CONTROL = 'public, max-age=300'
const PUBLIC_STORAGE_PREFIXES = ['images/', 'musics/', 'branding/']

const AVATAR_HASH_RATE_BUCKET = { windowSeconds: 1, maxAttempts: 5 }
const AVATAR_IP_RATE_BUCKET = { windowSeconds: 60, maxAttempts: 3000 }

const CALENDAR_YEAR_REGEX = /^\d{4}$/
const CALENDAR_TIME_REGEX = /^\d{4}$/
const MIN_CALENDAR_YEAR = 1970
const MAX_CALENDAR_YEAR = 2100

interface ByteRange {
  start: number
  end: number
}

function parseByteRange(header: string | null, size: number): ByteRange | 'unsatisfiable' | null {
  if (!header?.startsWith('bytes=')) {
    return null
  }
  const spec = header.slice(6).trim()
  if (spec.includes(',')) {
    return null
  }
  const [startRaw, endRaw] = spec.split('-')
  let start: number
  let end: number
  if (startRaw === '') {
    const n = Number.parseInt(endRaw ?? '', 10)
    if (!Number.isFinite(n) || n <= 0) {
      return 'unsatisfiable'
    }
    start = Math.max(0, size - n)
    end = size - 1
  } else {
    start = Number.parseInt(startRaw ?? '', 10)
    end = endRaw === undefined || endRaw === '' ? size - 1 : Number.parseInt(endRaw, 10)
    if (!Number.isFinite(start) || (!Number.isFinite(end) && endRaw !== '')) {
      return null
    }
  }
  if (start < 0 || start >= size || end < start) {
    return 'unsatisfiable'
  }
  return { start, end: Math.min(end, size - 1) }
}

function notFoundResponse(): Response {
  return new Response('Not Found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
  })
}

function badRequestResponse(): Response {
  return new Response(null, {
    status: 400,
    headers: { 'X-Content-Type-Options': 'nosniff' },
  })
}

function redirectResponse(location: string, cacheControl: string | null, extra?: Record<string, string>): Response {
  const headers = new Headers(extra)
  headers.set('Location', location)
  if (cacheControl !== null) {
    headers.set('Cache-Control', cacheControl)
  }
  return new Response(null, { status: 302, headers })
}

function conditionalBodyResponse(
  body: string | Uint8Array | Buffer,
  etag: string,
  ifNoneMatch: string | undefined,
  init: { contentType: string; cacheControl: string; contentLanguage: string | null; binary?: boolean },
): Response {
  const headers = new Headers({
    'Content-Type': init.contentType,
    'Cache-Control': init.cacheControl,
    ETag: etag,
  })
  if (init.contentLanguage !== null) {
    headers.set('Content-Language', init.contentLanguage)
  }
  if (init.binary === true) {
    headers.set('X-Content-Type-Options', 'nosniff')
  }
  if (ifNoneMatch !== undefined && etagHeaderMatches(ifNoneMatch, etag)) {
    return new Response(null, { status: 304, headers })
  }
  if (typeof body === 'string') {
    return new Response(body, { status: 200, headers })
  }
  const bytes = new Uint8Array(body)
  return new Response(new Blob([bytes], { type: init.contentType }), { status: 200, headers })
}

interface MediaBody {
  size: number
  etag: string
  open(start?: number, end?: number): ReadableStream<Uint8Array>
}

function mediaResponse(
  body: MediaBody,
  input: { ifNoneMatch: string | null; range: string | null },
  init: { contentType: string; cacheControl: string; vary?: string },
): Response {
  const cacheControl = `${init.cacheControl}, no-transform`
  const baseHeaders: Record<string, string> = {
    'Content-Type': init.contentType,
    'Cache-Control': cacheControl,
    ETag: body.etag,
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    ...(init.vary === undefined ? {} : { Vary: init.vary }),
  }
  if (input.ifNoneMatch !== null && etagHeaderMatches(input.ifNoneMatch, body.etag)) {
    return new Response(null, { status: 304, headers: baseHeaders })
  }
  const range = parseByteRange(input.range, body.size)
  if (range === 'unsatisfiable') {
    return new Response(null, {
      status: 416,
      headers: { ...baseHeaders, 'Content-Range': `bytes */${body.size}` },
    })
  }
  if (range !== null) {
    return new Response(body.open(range.start, range.end), {
      status: 206,
      headers: {
        ...baseHeaders,
        'Content-Length': String(range.end - range.start + 1),
        'Content-Range': `bytes ${range.start}-${range.end}/${body.size}`,
      },
    })
  }
  return new Response(body.open(), {
    status: 200,
    headers: { ...baseHeaders, 'Content-Length': String(body.size) },
  })
}

function bufferToMediaBody(buffer: Buffer, etag: string): MediaBody {
  return {
    size: buffer.byteLength,
    etag,
    open(start, end) {
      const slice = start === undefined ? buffer : buffer.subarray(start, (end ?? buffer.byteLength - 1) + 1)
      return new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(slice))
          controller.close()
        },
      })
    },
  }
}

function localMediaBody(object: { size: number; etag: string; absPath: string }): MediaBody {
  return {
    size: object.size,
    etag: object.etag,
    open: (start, end) => openStoredLocalObject(object.absPath, start, end),
  }
}

function isPublicStorageKey(key: string): boolean {
  if (key === '') {
    return false
  }
  for (const segment of key.split('/')) {
    if (segment === '' || segment.startsWith('.')) {
      return false
    }
  }
  return PUBLIC_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))
}

function s3RedirectOrThrow(
  redirect: { location: string; cacheControl: string } | 'unavailable' | null,
): Response | null {
  if (redirect === null) {
    return null
  }
  if (redirect === 'unavailable') {
    throw new DomainError('SERVICE_UNAVAILABLE', descriptorFor('storage.error.unavailable'))
  }
  return redirectResponse(redirect.location, redirect.cacheControl, { 'X-Content-Type-Options': 'nosniff' })
}

async function serveStorageObject(
  context: HandlerContext,
  rawPathname: string,
  search: string,
  headers: Headers,
): Promise<Response> {
  let key: string
  try {
    key = decodeURIComponent(rawPathname.slice(STORAGE_ROUTE_PREFIX.length))
  } catch {
    return badRequestResponse()
  }
  if (!isPublicStorageKey(key)) {
    return notFoundResponse()
  }

  const redirect = s3RedirectOrThrow(s3StorageRedirect(key, search, context.settings, context.runtime))
  if (redirect !== null) {
    return redirect
  }

  const lookup = await lookupStoredLocalObject(key, 'storage.local.http', 'local object')
  if (lookup === 'invalid-path') {
    return badRequestResponse()
  }
  if (lookup === 'missing') {
    return notFoundResponse()
  }

  const conditional = { ifNoneMatch: headers.get('if-none-match'), range: headers.get('range') }
  const original = { contentType: contentTypeForKey(key), cacheControl: DEFAULT_PUBLIC_CACHE_CONTROL }
  const transform = parseTransformRequest(search)
  if (transform === null) {
    return mediaResponse(localMediaBody(lookup), conditional, original)
  }

  const accept = headers.get('accept') ?? undefined
  const resolution = await resolveImageVariant(lookup, key, transform, accept)
  if (resolution.kind === 'failed') {
    return mediaResponse(localMediaBody(lookup), conditional, {
      ...original,
      cacheControl: TRANSFORM_FAILURE_CACHE_CONTROL,
      vary: 'Accept',
    })
  }
  if (resolution.kind === 'passthrough') {
    return mediaResponse(localMediaBody(lookup), conditional, original)
  }
  return mediaResponse(bufferToMediaBody(resolution.buffer, await contentEtag(resolution.buffer)), conditional, {
    contentType: resolution.contentType,
    cacheControl: DEFAULT_PUBLIC_CACHE_CONTROL,
    vary: 'Accept',
  })
}

async function serveEmbeddedFont(
  context: HandlerContext,
  rawPathname: string,
  search: string,
  headers: Headers,
): Promise<Response> {
  let pathname: string
  try {
    pathname = decodeURIComponent(rawPathname)
  } catch {
    return badRequestResponse()
  }
  const parsed = parseAssetUrlPath(pathname)
  if (parsed === null || parsed.route !== EMBEDDED_FONT_ROUTE_PREFIX) {
    return badRequestResponse()
  }
  const storageKey = parsed.key
  const redirect = s3RedirectOrThrow(s3StorageRedirect(storageKey, search, context.settings, context.runtime))
  if (redirect !== null) {
    return redirect
  }
  const lookup = await lookupStoredLocalObject(storageKey, 'fonts.embedded.http', 'embedded font file')
  if (lookup === 'invalid-path') {
    return badRequestResponse()
  }
  if (lookup === 'missing') {
    return notFoundResponse()
  }
  return mediaResponse(
    localMediaBody(lookup),
    { ifNoneMatch: headers.get('if-none-match'), range: headers.get('range') },
    { contentType: contentTypeForKey(storageKey), cacheControl: DEFAULT_PUBLIC_CACHE_CONTROL },
  )
}

function requirePngStem(filename: string): string | null {
  return filename.endsWith('.png') ? filename.slice(0, -4) : null
}

async function serveFeed(
  context: HandlerContext,
  kind: 'rss' | 'atom',
  scope: { category?: string; tag?: string },
  ifNoneMatch?: string,
): Promise<Response> {
  const { db, settings, localization } = context
  if (scope.category !== undefined && (await resolveCategoryBySlugOrName(db, scope.category)) === null) {
    return notFoundResponse()
  }
  if (scope.tag !== undefined && (await resolveTagBySlugOrName(db, scope.tag)) === null) {
    return notFoundResponse()
  }
  const scopeKey =
    scope.category !== undefined ? `cat:${scope.category}` : scope.tag !== undefined ? `tag:${scope.tag}` : 'all'
  const generateFeedsPort = context.runtime.integrations.publicResources?.generateFeeds
  const feed = await through(
    'feed',
    {
      scope: scopeKey,
      locale: localization.locale,
      version: APP_VERSION,
      settingsRevision: localization.revisions.feed,
    },
    cachedFeedPairSchema,
    () =>
      generateFeedsPort
        ? generateFeedsPort({ db, scope, locale: localization.locale, settings })
        : generateFeeds(db, { ...scope, locale: localization.locale, settings }),
  )
  const body = kind === 'rss' ? feed.rss : feed.atom
  const contentType = kind === 'rss' ? 'application/xml; charset=utf-8' : 'application/atom+xml; charset=utf-8'
  return conditionalBodyResponse(body, await contentEtag(body), ifNoneMatch, {
    contentType,
    cacheControl: FEED_CACHE_CONTROL,
    contentLanguage: localization.locale,
  })
}

async function serveSitemap(context: HandlerContext, ifNoneMatch?: string): Promise<Response> {
  const xml = await through(
    'sitemap',
    { settingsRevision: context.localization.revisions.sitemap },
    cachedSitemapXmlSchema,
    () => buildSitemapXml(context.db, context.settings),
  )
  return conditionalBodyResponse(xml, await contentEtag(xml), ifNoneMatch, {
    contentType: 'application/xml; charset=utf-8',
    cacheControl: SITEMAP_CACHE_CONTROL,
    contentLanguage: null,
  })
}

async function serveBranding(context: HandlerContext, path: string, url: URL, ifNoneMatch?: string): Promise<Response> {
  if (!isBrandingAssetPath(path)) {
    return notFoundResponse()
  }
  const resolved = await resolveSiteAsset(path, context.settings, context.runtime, {
    original: url.searchParams.has('original'),
  })
  if (!resolved) {
    return notFoundResponse()
  }
  return conditionalBodyResponse(resolved.content, `"${resolved.etag}"`, ifNoneMatch, {
    contentType: resolved.contentType,
    cacheControl: PUBLIC_REVALIDATED_CACHE_CONTROL,
    contentLanguage: null,
    binary: true,
  })
}

async function serveOg(
  context: HandlerContext,
  slug: string,
  isCategory: boolean,
  ifNoneMatch?: string,
): Promise<Response> {
  const { settings, localization, db } = context
  const candidates = isCategory
    ? [
        {
          cacheKeyPrefix: 'cat-',
          useSiteSummaryFallback: true,
          resolve: async () => {
            const category = await findCategoryBySlug(db, slug)
            return category ? { title: category.name, summary: category.description, cover: category.cover } : null
          },
        },
      ]
    : [
        {
          cacheKeyPrefix: '',
          useSiteSummaryFallback: false,
          resolve: async () => {
            const post = findPublicEntityMetaBySlug(db, 'post', slug)
            return post && isLive(post) ? { title: post.title, summary: post.summary, cover: post.cover } : null
          },
        },
        {
          cacheKeyPrefix: '',
          useSiteSummaryFallback: true,
          resolve: async () => {
            const page = findPublicEntityMetaBySlug(db, 'page', slug)
            return page && isLive(page) ? { title: page.title, summary: page.summary, cover: page.cover } : null
          },
        },
      ]
  const entities = await Promise.all(candidates.map((candidate) => candidate.resolve()))
  const selectedIndex = entities.findIndex((entity) => entity !== null)
  const entity = entities[selectedIndex]
  const candidate = candidates[selectedIndex]
  if (!entity || !candidate) {
    const suffix = brandingVersionSuffix(settings?.assets?.branding?.openGraph)
    return redirectResponse(
      joinUrl(requireBlogSettingsSection('siteIdentity', settings).website, `/images/open-graph.png${suffix}`),
      null,
      { 'X-Content-Type-Options': 'nosniff' },
    )
  }
  const summary =
    entity.summary ||
    (candidate.useSiteSummaryFallback ? requireBlogSettingsSection('siteIdentity', settings).description : '')
  const drawOpenGraphPort = context.runtime.integrations.publicResources?.drawOpenGraph
  const buffer = await through(
    'og',
    {
      slug: `${candidate.cacheKeyPrefix}${slug}`,
      title: entity.title,
      summary,
      cover: entity.cover,
      settingsRevision: localization.revisions.og,
    },
    renderedImageBufferSchema,
    () =>
      drawOpenGraphPort
        ? drawOpenGraphPort({ title: entity.title, summary, cover: entity.cover }, settings)
        : drawOpenGraph({ title: entity.title, summary, cover: entity.cover }, settings),
  )
  return conditionalBodyResponse(buffer, await contentEtag(buffer), ifNoneMatch, {
    contentType: PNG_CONTENT_TYPE,
    cacheControl: OG_CACHE_CONTROL,
    contentLanguage: null,
    binary: true,
  })
}

async function serveCalendar(
  context: HandlerContext,
  year: string,
  time: string,
  theme: 'light' | 'dark',
  ifNoneMatch?: string,
): Promise<Response> {
  if (!CALENDAR_YEAR_REGEX.test(year) || !CALENDAR_TIME_REGEX.test(time)) {
    return notFoundResponse()
  }
  const yearNum = Number(year)
  if (yearNum < MIN_CALENDAR_YEAR || yearNum > MAX_CALENDAR_YEAR) {
    return notFoundResponse()
  }
  const rawDate = `${year}-${time}`
  const date = parse(rawDate, 'yyyy-MMdd', new Date())
  if (!isValid(date) || format(date, 'yyyy-MMdd') !== rawDate) {
    return notFoundResponse()
  }
  const { settings, localization } = context
  const buffer = await through(
    'calendar',
    {
      date: format(date, 'yyyy-MM-dd'),
      theme,
      locale: localization.locale,
      version: APP_VERSION,
      settingsRevision: localization.revisions.calendar,
    },
    renderedImageBufferSchema,
    () => renderCalendar(date, theme, localization.locale, settings),
  )
  return conditionalBodyResponse(buffer, await contentEtag(buffer), ifNoneMatch, {
    contentType: PNG_CONTENT_TYPE,
    cacheControl: CALENDAR_CACHE_CONTROL,
    contentLanguage: localization.locale,
    binary: true,
  })
}

async function serveAvatarImage(
  context: HandlerContext,
  rawHash: string,
  size: string | undefined,
  ifNoneMatch?: string,
): Promise<Response> {
  const hash = rawHash.toLowerCase()
  const { exceeded } = context.rateLimits.tryKeyed(rateLimitKey('avatar', hash), AVATAR_HASH_RATE_BUCKET)
  if (exceeded) {
    const wire = toWireError(
      new DomainError('TOO_MANY_REQUESTS', descriptorFor('error.api.rateLimited')),
      createServerTranslator(context.localization.locale),
    )
    return new Response(wire.message, {
      status: wire.status,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        ...(wire.headers ? Object.fromEntries(new Headers(wire.headers)) : {}),
      },
    })
  }
  if (hash === '') {
    return redirectResponse(defaultAvatarPath(context.settings), null, { 'X-Content-Type-Options': 'nosniff' })
  }
  const serveAvatarPort = context.runtime.integrations.publicResources?.serveAvatar
  const avatar = await (serveAvatarPort
    ? serveAvatarPort({ db: context.db, hash, size: resolveAvatarSize(size), settings: context.settings })
    : serveAvatar(context.db, hash, resolveAvatarSize(size), context.settings))
  if (avatar.kind === 'redirect') {
    return redirectResponse(defaultAvatarPath(context.settings), null, { 'X-Content-Type-Options': 'nosniff' })
  }
  return conditionalBodyResponse(avatar.buffer, await contentEtag(avatar.buffer), ifNoneMatch, {
    contentType: PNG_CONTENT_TYPE,
    cacheControl: AVATAR_CACHE_CONTROL,
    contentLanguage: null,
    binary: true,
  })
}

async function serveMusicProxy(context: HandlerContext, kind: 'cover' | 'audio', url: URL): Promise<Response> {
  if (context.viewer === null) {
    throw new DomainError('UNAUTHORIZED')
  }
  if (!hasAtLeast(context.viewer.role, 'author')) {
    throw new DomainError('FORBIDDEN')
  }
  const parsedSource = musicProxySourceSchema.safeParse(url.searchParams.get('source'))
  const sourceId = url.searchParams.get('sourceId') ?? ''
  if (!parsedSource.success || sourceId === '') {
    throw new DomainError('BAD_REQUEST')
  }
  const result = await proxyMusicAsset(parsedSource.data, sourceId, kind)
  const headers = new Headers({
    'Content-Type': result.contentType,
    'Cache-Control': 'private, max-age=300',
  })
  if (result.attachment) {
    headers.set('Content-Disposition', 'attachment')
  }
  return new Response(result.body, { status: 200, headers })
}

function rateLimitIp(scope: string, bucket: keyof RateLimitSettings | RateLimitBucket): MiddlewareHandler<Env> {
  return async (c, next) => {
    const registry = c.var.requestContext.rateLimits
    const resolved = typeof bucket === 'string' ? registry.readBucket(bucket) : bucket
    const result = await registry
      .bucketLimiter(scope, () => resolved)
      .limit(rateLimitIpKey(c.var.requestContext.clientAddress))
    if (!result.success) {
      const retryAfter =
        result.reset === undefined ? '1' : String(Math.max(1, Math.ceil((result.reset - Date.now()) / 1000)))
      return new Response('Too Many Requests', {
        status: 429,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Retry-After': retryAfter,
          'X-Content-Type-Options': 'nosniff',
        },
      })
    }
    await next()
  }
}

async function runResource(context: HandlerContext, binary: boolean, fn: () => Promise<Response>): Promise<Response> {
  try {
    await hydrateBlogSettings(context.db)
    return await fn()
  } catch (error) {
    if (!isKnownError(error)) {
      throw error
    }
    const wire = toWireError(error, createServerTranslator(context.localization.locale))
    const headers = new Headers(wire.headers)
    headers.set('Content-Type', 'text/plain; charset=utf-8')
    if (binary) {
      headers.set('X-Content-Type-Options', 'nosniff')
    }
    return new Response(wire.message, { status: httpStatusOf(wire.status), headers })
  }
}

export function createPublicResourcesApp(): Hono<Env> {
  const app = new Hono<Env>()
  const feedLimit = rateLimitIp('feed', 'resource')
  const sitemapLimit = rateLimitIp('sitemap', 'resource')
  const imagesLimit = rateLimitIp('images', 'resource')
  const avatarIpLimit = rateLimitIp('avatar-ip', AVATAR_IP_RATE_BUCKET)
  const fontLimit = rateLimitIp('embedded-font', 'resource')
  const storageLimit = rateLimitIp('storage-object', 'resource')

  app.get('/feed', feedLimit, (c) =>
    runResource(c.var.requestContext, false, () =>
      serveFeed(c.var.requestContext, 'rss', {}, c.req.header('if-none-match')),
    ),
  )
  app.get('/feed/atom', feedLimit, (c) =>
    runResource(c.var.requestContext, false, () =>
      serveFeed(c.var.requestContext, 'atom', {}, c.req.header('if-none-match')),
    ),
  )
  app.get('/cats/:slug/feed', feedLimit, (c) =>
    runResource(c.var.requestContext, false, () =>
      serveFeed(c.var.requestContext, 'rss', { category: c.req.param('slug') }, c.req.header('if-none-match')),
    ),
  )
  app.get('/cats/:slug/feed/atom', feedLimit, (c) =>
    runResource(c.var.requestContext, false, () =>
      serveFeed(c.var.requestContext, 'atom', { category: c.req.param('slug') }, c.req.header('if-none-match')),
    ),
  )
  app.get('/tags/:slug/feed', feedLimit, (c) =>
    runResource(c.var.requestContext, false, () =>
      serveFeed(c.var.requestContext, 'rss', { tag: c.req.param('slug') }, c.req.header('if-none-match')),
    ),
  )
  app.get('/tags/:slug/feed/atom', feedLimit, (c) =>
    runResource(c.var.requestContext, false, () =>
      serveFeed(c.var.requestContext, 'atom', { tag: c.req.param('slug') }, c.req.header('if-none-match')),
    ),
  )
  app.get('/sitemap.xml', sitemapLimit, (c) =>
    runResource(c.var.requestContext, false, () => serveSitemap(c.var.requestContext, c.req.header('if-none-match'))),
  )

  for (const path of BRANDING_ASSET_PATHS) {
    app.get(path, (c) =>
      runResource(c.var.requestContext, true, () =>
        serveBranding(c.var.requestContext, path, new URL(c.req.url), c.req.header('if-none-match')),
      ),
    )
  }

  app.get('/images/og/cats/:filename', imagesLimit, (c) => {
    const stem = requirePngStem(c.req.param('filename'))
    if (stem === null) {
      return notFoundResponse()
    }
    return runResource(c.var.requestContext, true, () =>
      serveOg(c.var.requestContext, stem, true, c.req.header('if-none-match')),
    )
  })
  app.get('/images/og/:filename', imagesLimit, (c) => {
    const stem = requirePngStem(c.req.param('filename'))
    if (stem === null) {
      return notFoundResponse()
    }
    return runResource(c.var.requestContext, true, () =>
      serveOg(c.var.requestContext, stem, false, c.req.header('if-none-match')),
    )
  })
  app.get('/images/calendar/dark/:year/:filename', imagesLimit, (c) => {
    const time = requirePngStem(c.req.param('filename'))
    if (time === null) {
      return notFoundResponse()
    }
    return runResource(c.var.requestContext, true, () =>
      serveCalendar(c.var.requestContext, c.req.param('year'), time, 'dark', c.req.header('if-none-match')),
    )
  })
  app.get('/images/calendar/:year/:filename', imagesLimit, (c) => {
    const time = requirePngStem(c.req.param('filename'))
    if (time === null) {
      return notFoundResponse()
    }
    return runResource(c.var.requestContext, true, () =>
      serveCalendar(c.var.requestContext, c.req.param('year'), time, 'light', c.req.header('if-none-match')),
    )
  })
  app.get('/images/avatar/:filename', avatarIpLimit, (c) => {
    const hash = requirePngStem(c.req.param('filename'))
    if (hash === null) {
      return notFoundResponse()
    }
    return runResource(c.var.requestContext, true, () =>
      serveAvatarImage(
        c.var.requestContext,
        hash,
        new URL(c.req.url).searchParams.get('s') ?? undefined,
        c.req.header('if-none-match'),
      ),
    )
  })

  app.on(['GET', 'HEAD'], '/fonts/embedded/*', fontLimit, (c) =>
    runResource(c.var.requestContext, true, () =>
      serveEmbeddedFont(
        c.var.requestContext,
        new URL(c.req.url).pathname,
        new URL(c.req.url).search,
        c.req.raw.headers,
      ),
    ),
  )
  app.on(['GET', 'HEAD'], '/storage/*', storageLimit, (c) =>
    runResource(c.var.requestContext, true, () =>
      serveStorageObject(
        c.var.requestContext,
        new URL(c.req.url).pathname,
        new URL(c.req.url).search,
        c.req.raw.headers,
      ),
    ),
  )

  app.get('/admin/music/proxy/cover', (c) =>
    runResource(c.var.requestContext, false, () => serveMusicProxy(c.var.requestContext, 'cover', new URL(c.req.url))),
  )
  app.get('/admin/music/proxy/audio', (c) =>
    runResource(c.var.requestContext, false, () => serveMusicProxy(c.var.requestContext, 'audio', new URL(c.req.url))),
  )

  return app
}
