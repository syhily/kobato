import { readRaw, readSource, walkFiles } from '@tests/arch/repo-files'
import { importDeclarations, isRuntimeImport } from '@tests/arch/repo-imports'
import { describe, expect, it } from 'vitest'

const BASE_SETUP_DIR = 'tools/test/src/setup'
const BASE_SETUPS = ['node.ts', 'dom.ts', 'snaps.ts'] as const

const SETUP_ENTRY = /(?:^|\/)tests\/(?:utils\/setup\/[^/]+|setup)\.tsx?$/

function collectSetupEntries(root: string): string[] {
  return walkFiles(root, { extensions: ['.ts', '.tsx'] }).filter((file) => SETUP_ENTRY.test(file))
}

function composedSetupBases(source: string): string[] {
  return importDeclarations(source)
    .filter((occurrence) => isRuntimeImport(occurrence))
    .map((occurrence) => /^@kobato\/test\/setup\/(node|dom|snaps)$/.exec(occurrence.specifier)?.[1])
    .filter((base) => base !== undefined)
}

function importsTestingLibrary(source: string, specifier: string): boolean {
  return importDeclarations(source).some((occurrence) => occurrence.specifier.startsWith(specifier))
}

describe('test setup ownership', () => {
  it('the product-free Node base restores real timers and stays DOM-free', () => {
    const source = readRaw(`${BASE_SETUP_DIR}/node.ts`)
    expect(source).toMatch(/afterEach\(\(\)\s*=>\s*\{[^}]*vi\.useRealTimers\(\)/)
    expect(
      importsTestingLibrary(readSource(`${BASE_SETUP_DIR}/node.ts`), '@testing-library/'),
      'the Node base must not load jest-dom',
    ).toBe(false)
    expect(source, 'the Node base must not mock sonner').not.toContain('sonner')
  })

  it('the DOM setups compose the Node base instead of duplicating it', () => {
    for (const file of ['dom.ts', 'snaps.ts'] as const) {
      expect(composedSetupBases(readSource(`${BASE_SETUP_DIR}/${file}`)), `${file} must import the Node base`).toEqual([
        'node',
      ])
    }
    const dom = readRaw(`${BASE_SETUP_DIR}/dom.ts`)
    expect(
      importDeclarations(readSource(`${BASE_SETUP_DIR}/dom.ts`)).some(
        (occurrence) => occurrence.specifier === '@testing-library/jest-dom/vitest',
      ),
    ).toBe(true)
    expect(dom).toMatch(/afterEach\(\(\)\s*=>\s*\{\s*cleanup\(\)/)
    const snaps = readRaw(`${BASE_SETUP_DIR}/snaps.ts`)
    expect(
      importsTestingLibrary(readSource(`${BASE_SETUP_DIR}/snaps.ts`), '@testing-library/react'),
      'snapshot trees never mount React, so no cleanup',
    ).toBe(false)
    expect(snaps).not.toContain('jest-dom')
  })

  it('every product setup wrapper composes exactly one base and never duplicates its cleanup', () => {
    const wrappers = [...collectSetupEntries('apps'), ...collectSetupEntries('packages')].sort()

    expect(wrappers.length).toBeGreaterThan(10)
    for (const file of wrappers) {
      const source = readRaw(file)
      expect(new Set(composedSetupBases(source)).size, `${file} must compose exactly one tools/test setup base`).toBe(1)
      expect(source, `${file}: real-timer restore is owned by the base`).not.toContain('vi.useRealTimers')
    }
  })

  it('no setup still references the retired setup names', () => {
    const entries = [...collectSetupEntries('apps'), ...collectSetupEntries('packages')]
    for (const file of [...entries, ...BASE_SETUPS.map((name) => `${BASE_SETUP_DIR}/${name}`)]) {
      const source = readRaw(file)
      expect(source, file).not.toContain('@kobato/test/setup/unit')
      expect(source, file).not.toContain('@kobato/test/setup/it')
    }
  })
})
