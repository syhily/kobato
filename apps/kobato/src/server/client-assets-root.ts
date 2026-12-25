import { RELEASE_LAYOUT, releaseResource } from '@kobato/server/infra/distribution/layout'
import { join } from 'node:path'

export function clientAssetsRoot(resolveRelease: typeof releaseResource = releaseResource): string {
  const released = resolveRelease(RELEASE_LAYOUT.client)
  if (released !== null) {
    return released
  }
  return join(import.meta.dirname, '..', '..', 'build', 'workspace', 'client')
}
