import { REPO_ROOT } from '@kobato/test/repo-root'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const BINDING_LOCATOR = 'infra/distribution/native-require'
const NATIVE_WRAPPERS = ['sharp', '@napi-rs/canvas', '@duckdb/node-api'] as const

const COMPOSITION_ENTRIES = [
  'packages/server/src/bootstrap/start-kobato.ts',
  'apps/kobato/src/cli.ts',
  'packages/server/src/infra/image/process-worker.ts',
] as const

interface ImportDeclaration {
  specifier: string
  typeOnly: boolean
}

const SIDE_EFFECT_IMPORT = /^import\s+['"]([^'"]+)['"]/gm
const FROM_IMPORT = /^import\s+(type\s+)?[^'"]*?from\s+['"]([^'"]+)['"]/gm

function importDeclarations(source: string): ImportDeclaration[] {
  const found: { index: number; declaration: ImportDeclaration }[] = []
  for (const match of source.matchAll(SIDE_EFFECT_IMPORT)) {
    found.push({ index: match.index ?? 0, declaration: { typeOnly: false, specifier: match[1]! } })
  }
  for (const match of source.matchAll(FROM_IMPORT)) {
    found.push({ index: match.index ?? 0, declaration: { typeOnly: match[1] !== undefined, specifier: match[2]! } })
  }
  return found.sort((left, right) => left.index - right.index).map((entry) => entry.declaration)
}

describe('contract: native binding load order', () => {
  it('every composition entry installs the binding locator before any native wrapper can load', () => {
    for (const file of COMPOSITION_ENTRIES) {
      const source = readFileSync(join(REPO_ROOT, file), 'utf-8')
      const runtimeImports = importDeclarations(source).filter((declaration) => !declaration.typeOnly)
      const locatorIndex = runtimeImports.findIndex((declaration) => declaration.specifier.includes(BINDING_LOCATOR))
      expect(locatorIndex, `${file} must import the native binding locator`).toBeGreaterThanOrEqual(0)
      for (const wrapper of NATIVE_WRAPPERS) {
        const wrapperIndex = runtimeImports.findIndex(
          (declaration) => declaration.specifier === wrapper || declaration.specifier.startsWith(`${wrapper}/`),
        )
        if (wrapperIndex !== -1) {
          expect(locatorIndex, `${file} imports ${wrapper} before the binding locator`).toBeLessThan(wrapperIndex)
        }
      }
    }
  })
})
