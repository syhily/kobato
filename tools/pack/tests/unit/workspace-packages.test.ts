import { workspacePackagePaths } from '@kobato/pack/workspace-packages'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { describe, expect, it } from 'vitest'

describe('workspacePackagePaths', () => {
  const paths = workspacePackagePaths(REPO_ROOT)

  it('covers every workspace package, including a base that is itself a package', () => {
    expect(paths).toContain('packages/base/package.json')
    expect(paths).toContain('tools/pack/package.json')
    expect(paths).toContain('apps/kobato/package.json')
  })

  it('never descends into a package directory', () => {
    expect(paths).not.toContain('packages/font-split/benchmark/package.json')
  })

  it('returns each manifest once, sorted', () => {
    expect(new Set(paths).size).toBe(paths.length)
    expect([...paths].sort()).toEqual(paths)
  })
})
