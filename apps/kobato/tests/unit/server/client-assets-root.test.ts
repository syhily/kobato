import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import { clientAssetsRoot } from '@/server/client-assets-root'

const workspaceClientBuild = resolve(import.meta.dirname, '..', '..', '..', 'build', 'workspace', 'client')

describe('clientAssetsRoot', () => {
  it('resolves the workspace client build beside the backend bundle when releaseResource returns null', () => {
    const resolveRelease = vi.fn(() => null)
    expect(clientAssetsRoot(resolveRelease)).toBe(workspaceClientBuild)
    expect(resolveRelease).toHaveBeenCalledTimes(1)
  })

  it('resolves the client tree of the release directory when running from a release', () => {
    const resolveRelease = vi.fn(() => '/opt/kobato/current/client')
    expect(clientAssetsRoot(resolveRelease)).toBe('/opt/kobato/current/client')
  })
})
