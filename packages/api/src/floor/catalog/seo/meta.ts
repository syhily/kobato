import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { BlogSettingsBundle, SiteAssetBranding } from '@kobato/api/floor/settings/types'

import { ogImagePathForSlug } from '@kobato/api/floor/catalog/seo/og-image'
import { fallbackMessages } from '@kobato/api/floor/i18n/fallback-messages'
import { isSupportedLocale, toOpenGraphLocale } from '@kobato/api/floor/i18n/locales'
import { brandingVersionSuffix, extractXHandle } from '@kobato/api/floor/settings/presentation'
import { fromKeyValues, isRecord } from '@kobato/api/floor/utils/type-guards'
import { joinUrl } from '@kobato/api/floor/utils/urls'

export type SeoMetaDescriptor =
  | { title: string }
  | { name: string; content: string }
  | { property: string; content: string }
  | { tagName: 'link'; rel: string; href: string; type?: string; title?: string; sizes?: string }

export interface SeoI18n {
  locale: AppLocale
  messages: Readonly<Record<string, string>>
}

interface ArticleSeo {
  date: Date | string
  updated?: Date | string
  category?: string
  tags?: string[]
}

type SeoVariant = { kind: 'page'; article: ArticleSeo } | { kind: 'post'; article: ArticleSeo } | { kind: 'website' }

export interface FeedLinkOptions {
  rss?: string
  atom?: string
  title?: string
}

export interface RouteSeoOptions {
  title?: string
  titleKey?: UiMessageId
  description?: string
  pageUrl?: string
  ogImageUrl?: string
  ogImageAltText?: string
  variant?: SeoVariant
  canonical?: boolean
  prevUrl?: string
  nextUrl?: string
  noindex?: boolean
  feedLinks?: FeedLinkOptions
}

function absoluteUrl(url: string | undefined, website: string): string | undefined {
  if (!url) {
    return undefined
  }
  return url.startsWith('http') ? url : website + url
}

function resolveOgImage(
  website: string,
  ogImageUrl: string | undefined,
  branding: SiteAssetBranding | null | undefined,
): string {
  if (ogImageUrl === undefined) {
    return joinUrl(website, 'images/open-graph.png') + brandingVersionSuffix(branding?.openGraph)
  }
  return ogImageUrl.startsWith('http') ? ogImageUrl : joinUrl(website, ogImageUrl)
}

function ensureTwitterHandle(handle?: string): string | undefined {
  if (handle === undefined || handle === '') {
    return undefined
  }
  return handle.startsWith('@') ? handle : `@${handle}`
}

export function pageTitle(title?: string, bundle?: BlogSettingsBundle | null): string {
  const resolved = bundle ?? null
  const siteIdentity = resolved?.siteIdentity
  if (siteIdentity === null || siteIdentity === undefined) {
    return title ?? fallbackMessages['meta.preinstall']
  }
  return title === undefined
    ? `${siteIdentity.title} ${siteIdentity.titleSeparator} ${siteIdentity.description}`
    : `${title} ${siteIdentity.titleSeparator} ${siteIdentity.title}`
}

function baseTags(
  title: string,
  description: string,
  config: {
    title: string
    author: { name: string; url: string }
    keywords: string[]
    website: string
  },
  branding?: SiteAssetBranding | null,
): SeoMetaDescriptor[] {
  return [
    { title },
    { name: 'title', content: title },
    { name: 'description', content: description },
    { name: 'author', content: config.author.name },
    { tagName: 'link', rel: 'author', href: config.author.url },
    { name: 'keywords', content: config.keywords.join(',') },
    {
      tagName: 'link',
      rel: 'alternate',
      type: 'application/rss+xml',
      title: config.title,
      href: `${config.website}/feed/`,
    },
    {
      tagName: 'link',
      rel: 'alternate',
      type: 'application/atom+xml',
      title: config.title,
      href: `${config.website}/feed/atom/`,
    },
    { tagName: 'link', rel: 'sitemap', href: `${config.website}/sitemap.xml` },
    {
      tagName: 'link',
      rel: 'icon',
      href: `/favicon.ico${brandingVersionSuffix(branding?.faviconIco)}`,
      sizes: '32x32',
    },
    {
      tagName: 'link',
      rel: 'icon',
      href: `/favicon.svg${brandingVersionSuffix(branding?.faviconSvg)}`,
      type: 'image/svg+xml',
    },
    {
      tagName: 'link',
      rel: 'apple-touch-icon',
      href: `/apple-touch-icon.png${brandingVersionSuffix(branding?.appleTouchIcon)}`,
    },
    { tagName: 'link', rel: 'manifest', href: '/manifest.webmanifest' },
  ]
}

function robotsTags(noindex: boolean): SeoMetaDescriptor[] {
  return [
    { name: 'robots', content: noindex ? 'noindex,follow' : 'index, follow' },
    {
      name: 'googlebot',
      content: noindex
        ? 'noindex,follow'
        : 'index, follow, max-video-preview:-1, max-image-preview:large, max-snippet:-1',
    },
  ]
}

function ogTags(
  args: {
    variant: SeoVariant
    title: string
    description: string
    pageUrl: string
    imageUrl: string
    imageAlt: string
  },
  locale: string,
  og: { width: number; height: number },
): SeoMetaDescriptor[] {
  const type = args.variant.kind === 'website' ? 'website' : 'article'
  const meta: SeoMetaDescriptor[] = [
    { property: 'og:type', content: type },
    { property: 'og:locale', content: locale },
    { property: 'og:title', content: args.title },
    { property: 'og:description', content: args.description },
    { property: 'og:url', content: args.pageUrl },
    { property: 'og:image', content: args.imageUrl },
    { property: 'og:image:alt', content: args.imageAlt },
  ]
  if (og.width) {
    meta.push({ property: 'og:image:width', content: String(og.width) })
  }
  if (og.height) {
    meta.push({ property: 'og:image:height', content: String(og.height) })
  }
  return meta
}

function twitterTags(
  args: {
    title: string
    description: string
    imageUrl: string
    imageAlt: string
  },
  twitter: string | undefined,
): SeoMetaDescriptor[] {
  const site = ensureTwitterHandle(twitter)
  const meta: SeoMetaDescriptor[] = [
    { property: 'twitter:title', content: args.title },
    { property: 'twitter:description', content: args.description },
  ]
  if (site) {
    meta.push({ property: 'twitter:site', content: site }, { property: 'twitter:creator', content: site })
  }
  meta.push(
    { property: 'twitter:card', content: 'summary_large_image' },
    { property: 'twitter:image', content: args.imageUrl },
    { property: 'twitter:image:alt', content: args.imageAlt },
  )
  return meta
}

function articleTags(variant: SeoVariant, authorName: string, i18n?: SeoI18n | null): SeoMetaDescriptor[] {
  if (variant.kind === 'website') {
    return []
  }

  const meta: SeoMetaDescriptor[] = []
  if (variant.article.updated) {
    meta.push({ property: 'article:modified_time', content: toIsoString(variant.article.updated) })
  }
  meta.push(
    { property: 'article:published_time', content: toIsoString(variant.article.date) },
    { property: 'article:author', content: authorName },
  )
  const section =
    variant.kind === 'page'
      ? (i18n?.messages['meta.section.page'] ?? fallbackMessages['meta.section.page'])
      : variant.article.category
  if (section !== undefined && section !== '') {
    meta.push({ property: 'article:section', content: section })
  }
  if (variant.kind === 'post') {
    for (const tag of variant.article.tags ?? []) {
      meta.push({ property: 'article:tag', content: tag })
    }
  }
  return meta
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

export interface PostMetaShape {
  title: string
  slug: string
  summary: string
  permalink: string
  og?: string
  date: Date | string
  updated?: Date | string
  category: string
  tags: string[]
}

export function seoForPost(post: PostMetaShape): RouteSeoOptions {
  return {
    title: post.title,
    description: post.summary,
    pageUrl: post.permalink,
    ogImageUrl: post.og ? post.og : ogImagePathForSlug(post.slug),
    ogImageAltText: post.title,
    variant: {
      kind: 'post',
      article: {
        date: post.date,
        updated: post.updated,
        category: post.category,
        tags: post.tags,
      },
    },
    canonical: true,
  }
}

export interface PageMetaShape {
  title: string
  slug: string
  summary: string
  permalink: string
  og?: string
  date: Date | string
  updated?: Date | string
}

export function seoForPage(page: PageMetaShape): RouteSeoOptions {
  return {
    title: page.title,
    description: page.summary,
    pageUrl: page.permalink,
    ogImageUrl: page.og ? page.og : ogImagePathForSlug(page.slug),
    ogImageAltText: page.title,
    variant: {
      kind: 'page',
      article: { date: page.date, updated: page.updated },
    },
    canonical: true,
  }
}

function resolveTitle(
  title: string | undefined,
  titleKey: UiMessageId | undefined,
  i18n: SeoI18n | null | undefined,
): string | undefined {
  if (title !== undefined) {
    return title
  }
  if (titleKey === undefined) {
    return undefined
  }
  return i18n?.messages[titleKey]
}

export function routeMeta(
  {
    title,
    titleKey,
    description,
    pageUrl,
    ogImageUrl,
    ogImageAltText,
    variant = { kind: 'website' },
    canonical = false,
    prevUrl,
    nextUrl,
    noindex = false,
    feedLinks,
  }: RouteSeoOptions = {},
  bundle?: BlogSettingsBundle | null,
  i18n?: SeoI18n | null,
): SeoMetaDescriptor[] {
  const resolved = bundle ?? null
  const siteIdentity = resolved?.siteIdentity
  const rawTitle = resolveTitle(title, titleKey, i18n)
  if (resolved === null || siteIdentity === null || siteIdentity === undefined) {
    return [
      { title: rawTitle ?? i18n?.messages['meta.preinstall'] ?? fallbackMessages['meta.preinstall'] },
      ...robotsTags(true),
    ]
  }

  const seo = resolved.seo ?? {
    og: { width: 0, height: 0 },
    toc: { minHeadingLevel: 2, maxHeadingLevel: 4 },
  }
  const socials = resolved.socials ?? { socials: [] }

  const resolvedTitle = pageTitle(rawTitle, resolved)
  const resolvedDescription = description || siteIdentity.description
  const resolvedPageUrl = absoluteUrl(pageUrl, siteIdentity.website) || siteIdentity.website
  const imageUrl = resolveOgImage(siteIdentity.website, ogImageUrl, resolved?.assets?.branding)
  const imageAlt = ogImageAltText || resolvedTitle

  const meta: SeoMetaDescriptor[] = [
    ...baseTags(resolvedTitle, resolvedDescription, siteIdentity, resolved?.assets?.branding),
    ...robotsTags(noindex),
    ...ogTags(
      {
        variant,
        title: resolvedTitle,
        description: resolvedDescription,
        pageUrl: resolvedPageUrl,
        imageUrl,
        imageAlt,
      },
      toOpenGraphLocale(siteIdentity.locale),
      seo.og,
    ),
    ...articleTags(variant, siteIdentity.author.name, i18n),
    ...twitterTags(
      { title: resolvedTitle, description: resolvedDescription, imageUrl, imageAlt },
      extractXHandle(socials.socials),
    ),
  ]

  if (canonical) {
    meta.push({ tagName: 'link', rel: 'canonical', href: resolvedPageUrl })
  }
  const prevHref = absoluteUrl(prevUrl, siteIdentity.website)
  if (prevHref) {
    meta.push({ tagName: 'link', rel: 'prev', href: prevHref })
  }
  const nextHref = absoluteUrl(nextUrl, siteIdentity.website)
  if (nextHref) {
    meta.push({ tagName: 'link', rel: 'next', href: nextHref })
  }

  if (feedLinks) {
    const feedTitle = feedLinks.title ?? resolvedTitle
    const rssHref = absoluteUrl(feedLinks.rss, siteIdentity.website)
    if (rssHref) {
      meta.push({
        tagName: 'link',
        rel: 'alternate',
        type: 'application/rss+xml',
        title: feedTitle,
        href: rssHref,
      })
    }
    const atomHref = absoluteUrl(feedLinks.atom, siteIdentity.website)
    if (atomHref) {
      meta.push({
        tagName: 'link',
        rel: 'alternate',
        type: 'application/atom+xml',
        title: feedTitle,
        href: atomHref,
      })
    }
  }

  return meta
}

interface RootLoaderData {
  blogSettings?: BlogSettingsBundle | null
  i18n?: unknown
}

function isRootLoaderData(value: unknown): value is RootLoaderData {
  if (!isRecord(value)) {
    return false
  }
  const bs = value.blogSettings
  return bs === undefined || bs === null || isRecord(bs)
}

function rootLoaderData(matches: readonly unknown[]): RootLoaderData | undefined {
  const rootMatch = matches.find((m) => isRecord(m) && m.id === 'root')
  if (!isRecord(rootMatch) || !isRootLoaderData(rootMatch.loaderData)) {
    return undefined
  }
  return rootMatch.loaderData
}

export function bundleFromMatches(matches: readonly unknown[]): BlogSettingsBundle | null | undefined {
  const rootLoader = rootLoaderData(matches)
  if (rootLoader === undefined) {
    return undefined
  }
  return rootLoader.blogSettings ?? null
}

export function i18nFromMatches(matches: readonly unknown[]): SeoI18n | null {
  const candidate = rootLoaderData(matches)?.i18n
  if (!isRecord(candidate)) {
    return null
  }
  const { locale, messages } = candidate
  if (typeof locale !== 'string' || !isSupportedLocale(locale) || !isRecord(messages)) {
    return null
  }
  for (const value of Object.values(messages)) {
    if (typeof value !== 'string') {
      return null
    }
  }
  return {
    locale,
    messages: fromKeyValues(
      Object.entries(messages).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
    ),
  }
}

export function metaWithFallback({
  loaderData,
  matches,
  fallback,
}: {
  loaderData: { seo?: SeoMetaDescriptor[] } | undefined
  matches: readonly unknown[]
  fallback?: (bundle: BlogSettingsBundle | null | undefined) => SeoMetaDescriptor[]
}): SeoMetaDescriptor[] {
  const seo = loaderData?.seo
  if (seo !== undefined && seo.length > 0) {
    return seo
  }

  const bundle = bundleFromMatches(matches)
  if (fallback !== undefined) {
    return fallback(bundle)
  }
  return routeMeta(undefined, bundle, i18nFromMatches(matches))
}

export function titleMeta(titleKey: UiMessageId): (args: { matches: readonly unknown[] }) => SeoMetaDescriptor[] {
  return ({ matches }) => routeMeta({ titleKey }, bundleFromMatches(matches), i18nFromMatches(matches))
}
