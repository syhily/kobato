import { RELEASE_LAYOUT, releaseResource } from '@kobato/server/infra/distribution/layout'
import { join } from 'node:path'

export function clientAssetsRoot(): string {
  const released = releaseResource(RELEASE_LAYOUT.client)
  if (released !== null) {
    return released
  }
  return join(import.meta.dirname, '..', '..', 'build', 'workspace', 'client')
}
