import type { ResourceRedirect } from '@kobato/api/contracts/primitives'
import type {
  CalendarImageInput,
  CalendarImageOutput,
  OgImageInput,
  OgImageOutput,
} from '@kobato/api/contracts/public/images'
import type { HandlerContext } from '@kobato/server/http/request-context'

import { brandingVersionSuffix } from '@kobato/api/floor/settings/presentation'
import { contentEtag } from '@kobato/api/floor/utils/etag'
import { joinUrl } from '@kobato/api/floor/utils/urls'
import { imagesContract } from '@kobato/api/rpc/public/images'
import { findPublicEntityMetaBySlug } from '@kobato/db/sqlite/operations/content/entity-meta'
import { findCategoryBySlug } from '@kobato/db/sqlite/operations/taxonomy/category'
import { resolveImageRef } from '@kobato/server/domains/media/images/resolve'
import { isLive } from '@kobato/server/domains/publishing/live-gate'
import { requireSettingsSection } from '@kobato/server/floor/settings/snapshot'
import { contentNotFound } from '@kobato/server/http/content-not-found'
import { implementForAccess, rateLimitByIp, resourceRateLimit } from '@kobato/server/http/orpc-base'
import { resourceAnswer } from '@kobato/server/http/pipelines/resource-read'
import { APP_VERSION } from '@kobato/server/infra/app-identity'
import { through } from '@kobato/server/infra/cache/registry'
import { renderCalendar } from '@kobato/server/render/calendar/render'
import { drawOpenGraph } from '@kobato/server/render/og/render'
import { isValid, parse, format } from 'date-fns'
import { Buffer } from 'node:buffer'
import z from 'zod'

const renderedImageBufferSchema = z.instanceof(Buffer)

const impl = implementForAccess(imagesContract, 'public')

const OG_CACHE_CONTROL = 'public, max-age=3600'
const CALENDAR_CACHE_CONTROL = 'public, no-cache'
const CALENDAR_CONTENT_TYPE = 'image/png'

export const OG_REPRESENTATION = {
  contentType: 'image/png',
  cacheControl: OG_CACHE_CONTROL,
  contentLanguage: null,
} as const

const CALENDAR_TIME_REGEX = /^\d{4}$/
const MIN_CALENDAR_YEAR = 1970
const MAX_CALENDAR_YEAR = 2100

interface OgEntity {
  title: string
  summary: string
  cover: string
}

interface OgAdapter {
  cacheKeyPrefix: string
  useSiteSummaryFallback: boolean
  resolve: (db: HandlerContext['db'], slug: string) => Promise<OgEntity | null>
}

function ogFallback(context: HandlerContext): ResourceRedirect {
  const suffix = brandingVersionSuffix(context.settings?.assets?.branding?.openGraph)
  return {
    kind: 'redirect',
    location: joinUrl(
      requireSettingsSection('siteIdentity', context.settings).website,
      `/images/open-graph.png${suffix}`,
    ),
    cacheControl: null,
  }
}

async function ogAnswer(input: OgImageInput, context: HandlerContext): Promise<OgImageOutput> {
  const { settings, localization, db } = context
  const adapters = input.category === true ? [categoryOgAdapter] : [postOgAdapter, pageOgAdapter]
  const entities = await Promise.all(adapters.map((adapter) => adapter.resolve(db, input.slug)))
  const selectedIndex = entities.findIndex((entity) => entity !== null)
  const entity = entities[selectedIndex]
  const adapter = adapters[selectedIndex]
  if (!entity || !adapter) {
    return ogFallback(context)
  }

  const summary =
    entity.summary ||
    (adapter.useSiteSummaryFallback ? requireSettingsSection('siteIdentity', settings).description : '')
  const buffer = await through(
    'og',
    {
      slug: `${adapter.cacheKeyPrefix}${input.slug}`,
      title: entity.title,
      summary,
      cover: entity.cover,
      settingsRevision: localization.revisions.og,
    },
    renderedImageBufferSchema,
    () => drawOpenGraph({ title: entity.title, summary, cover: entity.cover }, settings),
  )
  return resourceAnswer(
    {
      ifNoneMatch: input.ifNoneMatch,
      etag: await contentEtag(buffer),
      body: () => new Blob([new Uint8Array(buffer)], { type: OG_REPRESENTATION.contentType }),
    },
    OG_REPRESENTATION,
  )
}

const postOgAdapter: OgAdapter = {
  cacheKeyPrefix: '',
  useSiteSummaryFallback: false,
  async resolve(db, slug) {
    const post = findPublicEntityMetaBySlug(db, 'post', slug)
    return post && isLive(post) ? { title: post.title, summary: post.summary, cover: post.cover } : null
  },
}

const pageOgAdapter: OgAdapter = {
  cacheKeyPrefix: '',
  useSiteSummaryFallback: true,
  async resolve(db, slug) {
    const page = findPublicEntityMetaBySlug(db, 'page', slug)
    return page && isLive(page) ? { title: page.title, summary: page.summary, cover: page.cover } : null
  },
}

const categoryOgAdapter: OgAdapter = {
  cacheKeyPrefix: 'cat-',
  useSiteSummaryFallback: true,
  async resolve(db, slug) {
    const category = await findCategoryBySlug(db, slug)
    return category ? { title: category.name, summary: category.description, cover: category.cover } : null
  },
}

async function calendarAnswer(input: CalendarImageInput, context: HandlerContext): Promise<CalendarImageOutput> {
  const { year, time, theme } = input
  if (!CALENDAR_TIME_REGEX.test(year) || !CALENDAR_TIME_REGEX.test(time)) {
    contentNotFound()
  }
  const yearNum = Number(year)
  if (yearNum < MIN_CALENDAR_YEAR || yearNum > MAX_CALENDAR_YEAR) {
    contentNotFound()
  }
  const rawDate = `${year}-${time}`
  const date = parse(rawDate, 'yyyy-MMdd', new Date())
  if (!isValid(date) || format(date, 'yyyy-MMdd') !== rawDate) {
    contentNotFound()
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
  const etag = await contentEtag(buffer)
  return resourceAnswer(
    {
      ifNoneMatch: input.ifNoneMatch,
      etag,
      body: () => new Blob([new Uint8Array(buffer)], { type: CALENDAR_CONTENT_TYPE }),
    },
    {
      contentType: CALENDAR_CONTENT_TYPE,
      cacheControl: CALENDAR_CACHE_CONTROL,
      contentLanguage: localization.locale,
    },
  )
}

const imagesRateLimit = rateLimitByIp('images', 'resource')

const resolveThumbhash = impl.resolveThumbhash.use(resourceRateLimit).handler(async ({ input, context }) => {
  const image = await resolveImageRef(context.db, input.src)
  return {
    thumbhash: image?.thumbhash ?? null,
    width: image?.width ?? null,
    height: image?.height ?? null,
  }
})

const og = impl.og.use(imagesRateLimit).handler(async ({ input, context }) => ogAnswer(input, context))

const calendar = impl.calendar
  .use(imagesRateLimit)
  .handler(async ({ input, context }) => calendarAnswer(input, context))

export const imageRouter = impl.router({
  resolveThumbhash,
  og,
  calendar,
})
