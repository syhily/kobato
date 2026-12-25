import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { isOnSiteOrigin, parseAssetUrlPath, type ParsedAssetUrl } from '@kobato/api/floor/assets/asset-url'
import { descriptorFor, DomainError } from '@kobato/server/infra/http/errors'

export type AssetUrlSettings = Pick<BlogSettingsBundle, 'assets' | 'siteIdentity'>

function trimTrailingSlash(value: string): string {
  return value.endsWith('/') ? value.slice(0, -1) : value
}

function trimLeadingSlash(value: string): string {
  return value.startsWith('/') ? value.slice(1) : value
}

function appendVersion(url: string, version: number | undefined): string {
  if (version === undefined) {
    return url
  }
  const sep = url.includes('?') ? '&' : '?'
  return `${url}${sep}v=${version}`
}

export function publicBaseUrl(settings: AssetUrlSettings | null | undefined): string | null {
  if (settings == null) {
    return null
  }
  const assets = settings.assets
  if (assets == null || settings.siteIdentity == null) {
    return null
  }
  const host = assets.asset.host.trim()
  if (host === '') {
    return null
  }
  return `${assets.asset.scheme}://${trimTrailingSlash(host)}`
}

export function siteWebsiteUrl(settings: Pick<AssetUrlSettings, 'siteIdentity'> | null | undefined): string {
  if (settings?.siteIdentity == null) {
    return ''
  }
  return trimTrailingSlash(settings.siteIdentity.website)
}

export interface ResolveAssetUrlOptions {
  route?: string
  stripPrefix?: string
}

export function resolveAssetUrl(
  settings: AssetUrlSettings | null | undefined,
  storagePath: string,
  updatedAtMs?: number,
  options?: ResolveAssetUrlOptions,
): string {
  const website = siteWebsiteUrl(settings)
  if (website === '') {
    throw new DomainError('SERVICE_UNAVAILABLE', descriptorFor('storage.error.siteUrlMissing'))
  }
  let key = trimLeadingSlash(storagePath)
  if (options?.stripPrefix !== undefined && key.startsWith(options.stripPrefix)) {
    key = key.slice(options.stripPrefix.length)
  }
  const route = options?.route ?? '/storage/'
  return appendVersion(`${website}${route}${key}`, updatedAtMs)
}

export function safeResolveAssetUrl(
  settings: AssetUrlSettings | null | undefined,
  storagePath: string,
  updatedAtMs?: number,
): string | null {
  try {
    return resolveAssetUrl(settings, storagePath, updatedAtMs)
  } catch (error) {
    if (error instanceof DomainError) {
      return null
    }
    throw error
  }
}

interface ParseAssetUrlOptions {
  siteOrigin?: string
  anyOrigin?: boolean
}

function stripQueryAndFragment(url: string): string {
  const cut = url.search(/[?#]/)
  return cut === -1 ? url : url.slice(0, cut)
}

export function parseAssetUrl(url: string, options: ParseAssetUrlOptions = {}): ParsedAssetUrl | null {
  if (url.startsWith('/') && !url.startsWith('//')) {
    return parseAssetUrlPath(stripQueryAndFragment(url))
  }
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    return null
  }
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (options.anyOrigin !== true) {
    const siteOrigin = options.siteOrigin
    if (siteOrigin === undefined || siteOrigin === '' || !isOnSiteOrigin(parsed, siteOrigin)) {
      return null
    }
  }
  return parseAssetUrlPath(parsed.pathname)
}
