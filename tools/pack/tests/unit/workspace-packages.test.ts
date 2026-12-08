import { workspacePackagePaths } from '@kobato/pack/workspace-packages'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('workspacePackagePaths', () => {
  const paths = workspacePackagePaths(REPO_ROOT)

  it('covers every workspace package', () => {
    expect(paths).toContain('packages/api/package.json')
    expect(paths).toContain('tools/pack/package.json')
    expect(paths).toContain('apps/kobato/package.json')
  })

  it('never descends into a package directory', async () => {
    const root = await mkdtemp(join(tmpdir(), 'kobato-workspace-packages-'))
    const manifest = async (path: string) => {
      await mkdir(dirname(join(root, path)), { recursive: true })
      await writeFile(join(root, path), '{}')
    }
    await Promise.all([
      manifest('apps/demo/package.json'),
      manifest('apps/demo/nested/package.json'),
      manifest('apps/demo/node_modules/dep/package.json'),
      manifest('packages/solo/package.json'),
      manifest('tools/group/tool/package.json'),
    ])
    try {
      expect(workspacePackagePaths(root)).toEqual([
        'apps/demo/package.json',
        'packages/solo/package.json',
        'tools/group/tool/package.json',
      ])
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('returns each manifest once, sorted', () => {
    expect(new Set(paths).size).toBe(paths.length)
    expect([...paths].sort()).toEqual(paths)
  })
})
