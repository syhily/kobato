import { readdirSync, readFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

const POLICY_MODULES = new Set(['url-policy', 'escape-html', 'clean-dom', 'sanitize-html'])

const ALLOWED_URL_POLICY_IMPORTERS = ['packages/document/src/nodes/base/render-context.ts']

const ALLOWED_CLEAN_DOM_IMPORTERS = ['packages/document/src/nodes/base/render-context.ts']

function listSourceFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true })
    .map(String)
    .filter((name) => /\.tsx?$/.test(name))
}

function importSpecifiers(source: string): string[] {
  const statics = source.matchAll(/(?:^|\s)from\s+['"]([^'"]+)['"]/g)
  const sideEffects = source.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm)
  const dynamics = source.matchAll(/import\s*\(\s*['"]([^'"]+)['"]/g)
  return [...statics, ...sideEffects, ...dynamics].map((match) => match[1])
}

function policyImportsOf(file: string): string[] {
  const basenames = importSpecifiers(readFileSync(file, 'utf8')).map((specifier) => specifier.split('/').pop()!)
  return [...new Set(basenames.filter((basename) => POLICY_MODULES.has(basename)))].sort()
}

describe('render policy import guard', () => {
  it('no card source under src/nodes/base/nodes imports policy modules directly', () => {
    const nodesDir = join('packages', 'document', 'src', 'nodes', 'base', 'nodes')
    const offenders: Record<string, string[]> = {}

    for (const name of listSourceFiles(nodesDir)) {
      const imports = policyImportsOf(join(nodesDir, name))
      if (imports.length > 0) {
        offenders[name.split(sep).join('/')] = imports
      }
    }

    expect(offenders).toEqual({})
  })

  it('the seam is the only url-policy importer under nodes', () => {
    const importers = listSourceFiles(join('packages', 'document', 'src', 'nodes'))
      .map((name) => `packages/document/src/nodes/${name.split(sep).join('/')}`)
      .filter((file) => policyImportsOf(file).includes('url-policy'))
      .sort()

    expect(importers).toEqual(ALLOWED_URL_POLICY_IMPORTERS)
  })

  it('the seam is the only clean-dom importer', () => {
    const importers = listSourceFiles(join('packages', 'document', 'src'))
      .map((name) => `packages/document/src/${name.split(sep).join('/')}`)
      .filter((file) => policyImportsOf(file).includes('clean-dom'))
      .sort()

    expect(importers).toEqual(ALLOWED_CLEAN_DOM_IMPORTERS)
  })
})
