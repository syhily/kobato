import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { AppRuntime } from '@kobato/server/infra/runtime'

import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { parseTransformRequest } from '@kobato/server/domains/media/storage/transform-request'
import { publicBaseUrl } from '@kobato/server/infra/storage/public-url'

const STORAGE_REDIRECT_CACHE_CONTROL = 'public, max-age=300'

const TEMPLATE_DEFAULT_QUALITY = 100

function buildRedirectLocation(objectUrl: string, search: string, settings: BlogSettingsBundle | null): string {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  let location = objectUrl

  const request = parseTransformRequest(search)
  const template = request === null ? '' : readUrlTemplate(settings)
  if (request !== null && template !== '') {
    const quality = request.quality ?? TEMPLATE_DEFAULT_QUALITY
    location = template
      .replaceAll('{width}', String(request.width))
      .replaceAll('{height}', String(request.height))
      .replaceAll('{quality}', String(quality))
    location = location.includes('{src}') ? location.replaceAll('{src}', objectUrl) : `${objectUrl}${location}`
    for (const name of ['w', 'h', 'q']) {
      params.delete(name)
    }
  }

  const preserved = params.toString()
  if (preserved !== '') {
    const sep = location.includes('?') ? '&' : '?'
    location = `${location}${sep}${preserved}`
  }
  return location
}

function readUrlTemplate(settings: BlogSettingsBundle | null): string {
  try {
    return requireBlogSettingsSection('assets', settings).storage.urlTemplate.trim()
  } catch {
    return ''
  }
}

function encodeKeyForUrl(key: string): string {
  return key.split('/').map(encodeURIComponent).join('/')
}

export function s3StorageRedirect(
  key: string,
  search: string,
  settings: BlogSettingsBundle | null,
  runtime: AppRuntime,
): { location: string; cacheControl: string } | 'unavailable' | null {
  if (!runtime.storage.isS3Primary()) {
    return null
  }
  const base = publicBaseUrl(settings)
  if (base === null) {
    return 'unavailable'
  }
  return {
    location: buildRedirectLocation(`${base}/${encodeKeyForUrl(key)}`, search, settings),
    cacheControl: STORAGE_REDIRECT_CACHE_CONTROL,
  }
}
