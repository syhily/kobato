import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { DEFAULT_SVG } from '@kobato/server/assets/defaults'
import { resolveSiteAsset } from '@kobato/server/domains/media/branding/routes'
import { getActiveRuntime } from '@kobato/server/infra/active-runtime'
import { Buffer } from 'node:buffer'

export async function logoDark(settings: BlogSettingsBundle): Promise<Buffer> {
  const runtime = getActiveRuntime()
  if (runtime === null) {
    return Buffer.from(DEFAULT_SVG.logoDarkSvg, 'utf8')
  }
  const resolved = await resolveSiteAsset('/logo-dark.svg', settings, runtime)
  if (!resolved) {
    throw new Error('logo-dark.svg not registered in ASSET_ROUTES')
  }
  return resolved.content
}
