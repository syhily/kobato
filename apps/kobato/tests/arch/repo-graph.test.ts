import type { WorkspaceModel } from '@tests/arch/repo-graph'

import { createWorkspaceModel, diffAuditedEdges } from '@tests/arch/repo-graph'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let tempRoot: string
let model: WorkspaceModel
let deepModel: WorkspaceModel

const GAMMA_EXPORTS = {
  '.': './src/index.ts',
  './client': { types: ['./src/client.ts'], default: './src/client.ts' },
  './parts/*': './src/parts/*',
}

beforeAll(() => {
  tempRoot = mkdtempSync(join(tmpdir(), 'repo-graph-'))
  const write = (rel: string, content: string): void => {
    const full = join(tempRoot, rel)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, content)
  }
  write(
    'packages/alpha/package.json',
    '{"name":"alpha","dependencies":{"beta":"*","gamma":"*","left-pad":"^1.0.0"},"devDependencies":{"typescript":"5.0.0"},"optionalDependencies":{"fsevents":"*"},"peerDependencies":{"react":"^19.0.0"}}',
  )
  write('packages/alpha/src/index.ts', "export const alpha = 'a'\n")
  write('packages/alpha/src/helper.ts', "export const helper = 'h'\n")
  write('packages/alpha/src/style.css', '.a { color: red }\n')
  write('packages/alpha/src/node_modules/vendor.ts', "export const vendor = 'v'\n")
  write('packages/alpha/tests/unit.test.ts', "import { alpha } from 'alpha'\n")
  write('packages/beta/package.json', '{"name":"beta","dependencies":{"alpha":"*","gamma":"*"}}')
  write('packages/beta/src/index.ts', "export const beta = 'b'\n")
  write(
    'packages/gamma/package.json',
    '{"name":"gamma","dependencies":{"beta":"*"},"exports":' + JSON.stringify(GAMMA_EXPORTS) + '}',
  )
  write('packages/gamma/src/index.ts', "export const gamma = 'g'\n")
  write('packages/gamma/src/client.ts', "export const client = 'c'\n")
  write('packages/gamma/src/parts/one.ts', 'export const one = 1\n')
  mkdirSync(join(tempRoot, 'apps'), { recursive: true })
  mkdirSync(join(tempRoot, 'tools'), { recursive: true })
  model = createWorkspaceModel(tempRoot)
  const deepRoot = join(tempRoot, 'deep', 'nest', 'site')
  write('deep/nest/site/packages/one/package.json', '{"name":"one"}')
  write('deep/nest/site/packages/one/src/a.ts', 'export const a = 1\n')
  mkdirSync(join(deepRoot, 'apps'), { recursive: true })
  mkdirSync(join(deepRoot, 'tools'), { recursive: true })
  deepModel = createWorkspaceModel(deepRoot)
})

afterAll(() => {
  rmSync(tempRoot, { recursive: true, force: true })
})

describe('repo-graph', () => {
  it('resolves a file in src or tests to its owning package and null outside every package', () => {
    expect(model.packageOf('packages/alpha/src/index.ts')).toEqual({ name: 'alpha', dir: 'packages/alpha' })
    expect(model.packageOf('packages/alpha/tests/unit.test.ts')).toEqual({ name: 'alpha', dir: 'packages/alpha' })
    expect(model.packageDirOf('packages/alpha/src/helper.ts')).toBe('packages/alpha')
    expect(model.packageDirOf('packages/alpha')).toBe('packages/alpha')
    expect(model.packageOf('packages/stray/other.ts')).toBeNull()
    expect(model.packageOf('apps/gone/one.ts')).toBeNull()
  })

  it('collects the package list and walks sources at a root nested deeper than the repository', () => {
    expect(deepModel.packages).toEqual([{ name: 'one', dir: 'packages/one' }])
    expect(deepModel.sourceFiles('packages/one/src')).toEqual(['packages/one/src/a.ts'])
    expect(deepModel.packageDirOf('packages/one/src/a.ts')).toBe('packages/one')
    expect(deepModel.hasSourceTree({ name: 'one', dir: 'packages/one' })).toBe(true)
  })

  it('reads manifests and lists declared dependencies apart from internal ones', () => {
    expect(model.manifestOf('packages/gamma')).toEqual({
      name: 'gamma',
      dependencies: { beta: '*' },
      exports: GAMMA_EXPORTS,
    })
    expect(model.declaredDependencies('alpha')).toEqual([
      'beta',
      'gamma',
      'left-pad',
      'typescript',
      'fsevents',
      'react',
    ])
    expect(model.declaredDependencies('alpha', ['optionalDependencies', 'peerDependencies'])).toEqual([
      'fsevents',
      'react',
    ])
    expect(model.internalDependencies('alpha')).toEqual(['beta', 'gamma'])
    expect(model.internalDependencies('beta')).toEqual(['alpha', 'gamma'])
    expect(model.internalDependencies('gamma')).toEqual(['beta'])
    expect(model.declaredDependencies('gamma', ['devDependencies'])).toEqual([])
    expect(model.hasSourceTree({ name: 'stray', dir: 'packages/stray' })).toBe(false)
  })

  it('surfaces a package exports map and prefix-resolves specifiers to their target package', () => {
    expect(model.exportsOf('packages/gamma')).toEqual(GAMMA_EXPORTS)
    expect(model.exportsOf('packages/alpha')).toEqual({})
    expect(model.targetsOf('gamma/parts/one')).toBe('gamma')
    expect(model.targetsOf('beta')).toBe('beta')
    expect(model.targetsOf('left-pad')).toBeUndefined()
    expect(model.targetsOf('alpha/helper')).toBe('alpha')
  })

  it('collects workspace edges and reports package cycles in canonical form, rotating to the smallest member', () => {
    expect(model.workspaceEdges()).toEqual(
      new Map([
        ['alpha', ['beta', 'gamma']],
        ['beta', ['alpha', 'gamma']],
        ['gamma', ['beta']],
      ]),
    )
    expect(model.workspaceDependencyCycles()).toEqual([
      ['alpha', 'beta', 'alpha'],
      ['beta', 'gamma', 'beta'],
    ])
  })

  it('scopes sourceFiles to the requested trees over the shared ignore set', () => {
    expect(model.sourceFiles('packages/alpha/src')).toEqual([
      'packages/alpha/src/helper.ts',
      'packages/alpha/src/index.ts',
    ])
    expect(model.sourceFiles('packages/alpha/src', 'packages/gamma/src/parts')).toEqual([
      'packages/alpha/src/helper.ts',
      'packages/alpha/src/index.ts',
      'packages/gamma/src/parts/one.ts',
    ])
    expect(model.sourceFiles('packages/alpha/src', { extensions: ['.css'] })).toEqual(['packages/alpha/src/style.css'])
    expect(model.sourceFiles('packages/gone')).toEqual([])
  })

  it('extracts css @import specifiers', () => {
    expect(model.cssImportSpecifiers('@import \'./a.css\';\n@import "b";\nconst c = 1\n')).toEqual(['./a.css', 'b'])
    expect(model.cssImportSpecifiers('const only = 1\n')).toEqual([])
  })

  it('diffs audited edges in both directions', () => {
    const edgeKey = (from: string, to: string): string => `${from}->${to}`
    expect(
      diffAuditedEdges(new Map<string, readonly string[]>([['a->b', ['x.ts: import']]]), { a: [] }, edgeKey),
    ).toEqual({
      unexpected: [{ key: 'a->b', sites: ['x.ts: import'] }],
      stale: [],
    })
    expect(diffAuditedEdges(new Map<string, readonly string[]>(), { a: ['b'] }, edgeKey)).toEqual({
      unexpected: [],
      stale: [{ from: 'a', to: 'b' }],
    })
    expect(
      diffAuditedEdges(new Map<string, readonly string[]>([['a->b', ['x.ts: import']]]), { a: ['b'] }, edgeKey),
    ).toEqual({
      unexpected: [],
      stale: [],
    })
  })

  it('looks allowlist rows up through the pin’s own key format', () => {
    const edgeKey = (from: string, to: string): string => `${from} -> ${to}`
    expect(
      diffAuditedEdges(new Map<string, readonly string[]>([['a -> b', ['x.ts: import']]]), { a: ['b'] }, edgeKey),
    ).toEqual({
      unexpected: [],
      stale: [],
    })
  })
})
