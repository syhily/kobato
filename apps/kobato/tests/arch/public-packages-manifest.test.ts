import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const API_CONTRACT_EXTERNALS = [
  '@date-fns/tz',
  '@formatjs/icu-messageformat-parser',
  '@orpc/client',
  '@orpc/contract',
  'date-fns',
  'dompurify',
  'jsdom',
  'node:http',
  'slugify',
  'zod',
]

const PUBLIC_PACKAGE_DIRS = ['packages/api', 'packages/sdk']

interface Manifest {
  name: string
  dependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

interface ImportHit {
  typeOnly: boolean
  name: string
}

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      sourceFiles(full, out)
    } else if (/\.(ts|tsx)$/.test(entry)) {
      out.push(full)
    }
  }
  return out
}

function readManifest(dir: string): Manifest {
  return unsafeCast<Manifest>(JSON.parse(readFileSync(join(REPO_ROOT, dir, 'package.json'), 'utf8')))
}

function packageName(specifier: string): string {
  if (specifier.startsWith('node:')) {
    return specifier
  }
  return specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : (specifier.split('/')[0] ?? '')
}

function importHits(source: string): ImportHit[] {
  const hits: ImportHit[] = []
  const record = (typeOnly: boolean, specifier: string | undefined) => {
    if (specifier === undefined || specifier.startsWith('.') || specifier.startsWith('/')) {
      return
    }
    hits.push({ typeOnly, name: packageName(specifier) })
  }
  for (const pattern of [
    /^\s*import\s+(type\s+)?[^'"]*?from\s+['"]([^'"]+)['"]/gm,
    /^\s*export\s+(type\s+)?[^'"]*?from\s+['"]([^'"]+)['"]/gm,
  ]) {
    for (const match of source.matchAll(pattern)) {
      record(match[1] !== undefined, match[2])
    }
  }
  for (const match of source.matchAll(/\bimport\s*\(?\s*['"]([^'"]+)['"]/g)) {
    record(false, match[1])
  }
  return hits
}

function runtimeImports(dir: string): Map<string, ImportHit[]> {
  const imported = new Map<string, ImportHit[]>()
  for (const file of sourceFiles(join(REPO_ROOT, dir, 'src'))) {
    for (const hit of importHits(readFileSync(file, 'utf8'))) {
      imported.set(hit.name, [...(imported.get(hit.name) ?? []), hit])
    }
  }
  return imported
}

describe('arch: the public packages publish a truthful manifest (ADR-0008 §12)', () => {
  it('the contract imports no framework, not even as a type — its external specifiers are exactly the allow-list', () => {
    const imported = runtimeImports('packages/api')
    const external = [...imported.keys()].filter((name) => name !== readManifest('packages/api').name).sort()
    expect(external).toEqual(API_CONTRACT_EXTERNALS)
  })

  for (const dir of PUBLIC_PACKAGE_DIRS) {
    it(`${dir}: dependencies and peerDependencies name every package src imports at runtime`, () => {
      const manifest = readManifest(dir)
      const declared = new Set([
        ...Object.keys(manifest.dependencies ?? {}),
        ...Object.keys(manifest.peerDependencies ?? {}),
      ])
      const undeclared = [...runtimeImports(dir)]
        .filter(([name, hits]) => name !== manifest.name && hits.some((hit) => !hit.typeOnly))
        .map(([name]) => name)
        .filter((name) => !declared.has(name))
      expect(undeclared).toEqual([])
    })
  }
})
