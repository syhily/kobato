import { Buffer } from 'node:buffer'

import { resolveSiteAsset } from '../../domains/assets/services/routes'

export async function logoDark(): Promise<Buffer> {
  const resolved = await resolveSiteAsset('/logo-dark.svg')
  if (!resolved) {
    throw new Error('logo-dark.svg not registered in ASSET_ROUTES')
  }
  return resolved.content
}
