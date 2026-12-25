import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { resolveSiteAsset } from '@kobato/server/domains/media/branding/routes'
import { Buffer } from 'node:buffer'

export async function logoDark(settings: BlogSettingsBundle): Promise<Buffer> {
  const resolved = await resolveSiteAsset('/logo-dark.svg', settings, requireProductionRuntime())
  if (!resolved) {
    throw new Error('logo-dark.svg not registered in ASSET_ROUTES')
  }
  return resolved.content
}

import { requireProductionRuntime } from '@kobato/server/infra/runtime'
