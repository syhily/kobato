import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { clientAssetsRoot } from '@/server/client-assets-root'

vi.mock('@kobato/server/infra/distribution/layout', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@kobato/server/infra/distribution/layout')>()
  return { ...actual, releaseResource: vi.fn(() => null) }
})

const { releaseResource } = await import('@kobato/server/infra/distribution/layout')
const releaseResourceMock = vi.mocked(releaseResource)
const workspaceClientBuild = resolve(import.meta.dirname, '..', '..', '..', 'build', 'workspace', 'client')

afterEach(() => {
  releaseResourceMock.mockReset()
  releaseResourceMock.mockReturnValue(null)
})

describe('clientAssetsRoot', () => {
  it('resolves the workspace client build beside the backend bundle when running from the build tree', () => {
    expect(clientAssetsRoot()).toBe(workspaceClientBuild)
    expect(releaseResourceMock).toHaveBeenCalledTimes(1)
  })

  it('never consults the working directory', () => {
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue('/nonexistent/working/directory')
    try {
      expect(clientAssetsRoot()).toBe(workspaceClientBuild)
    } finally {
      cwd.mockRestore()
    }
  })

  it('resolves the client tree of the release directory when running from a release', () => {
    releaseResourceMock.mockReturnValue('/opt/kobato/current/client')

    expect(clientAssetsRoot()).toBe('/opt/kobato/current/client')
  })
})
