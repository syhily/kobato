import { REPO_ROOT } from '@kobato/test/repo-root'
import { expectLivePaths, readRaw, walkFiles } from '@tests/arch/repo-files'
import { importsOf } from '@tests/arch/repo-imports'
import { existsSync, readdirSync } from 'node:fs'
import { dirname as posixDirname, join as posixJoin, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const CSS_EXTENSION: readonly string[] = ['.css']
const MODULE_EXTENSIONS: readonly string[] = ['.ts', '.tsx']

const SOURCE_ROOTS = [
  { packageRoot: 'apps/kobato', sourceRoot: 'apps/kobato/src' },
  { packageRoot: 'apps/sayaka', sourceRoot: 'apps/sayaka/src' },
  { packageRoot: 'apps/inkling-demo', sourceRoot: 'apps/inkling-demo/src' },
  { packageRoot: 'packages/inkling', sourceRoot: 'packages/inkling/src' },
  { packageRoot: 'packages/sdk', sourceRoot: 'packages/sdk/src' },
] as const

const SOURCE_PARTIALS = [
  { file: 'packages/inkling/src/styles/cards.css', specifier: '@kobato/inkling/styles/cards.css' },
  { file: 'packages/sdk/src/styles/cards.css', specifier: '@kobato/sdk/styles/cards.css' },
  { file: 'packages/sdk/src/styles/document.css', specifier: '@kobato/sdk/styles/document.css' },
  { file: 'apps/sayaka/src/ui/styles/public.css', specifier: '@/ui/styles/public.css' },
  { file: 'apps/kobato/src/ui/styles/admin.css', specifier: '../ui/styles/admin.css' },
] as const

const WEB_PARTIAL_REQUIRED_SOURCES = {
  'apps/sayaka/src/ui/styles/public.css': ['..'],
  'apps/kobato/src/ui/styles/admin.css': ['..'],
  'packages/inkling/src/styles/cards.css': ['../host-cards'],
  'packages/sdk/src/styles/cards.css': ['../cards'],
  'packages/sdk/src/styles/document.css': ['../document'],
} as const

describe('Tailwind source ownership', () => {
  it('keeps every @source inside the package that owns the stylesheet', () => {
    const seen = new Set<string>()
    for (const { packageRoot, sourceRoot } of SOURCE_ROOTS) {
      for (const file of walkFiles(sourceRoot, { extensions: CSS_EXTENSION })) {
        const source = readRaw(file)
        for (const match of source.matchAll(/@source\s+['"]([^'"]+)['"]/g)) {
          const target = posixJoin(posixDirname(file), match[1])
          expect(target === packageRoot || target.startsWith(`${packageRoot}/`), `${file}: ${match[1]}`).toBe(true)
          seen.add(file)
        }
      }
    }

    const requiredSheets = [
      'apps/kobato/src/styles/admin.css',
      'apps/sayaka/src/styles/public.css',
      'apps/sayaka/src/ui/styles/public.css',
      'apps/inkling-demo/src/styles/public.css',
      'apps/kobato/src/ui/styles/admin.css',
      'packages/inkling/src/styles/cards.css',
      'packages/sdk/src/styles/cards.css',
      'packages/sdk/src/styles/document.css',
      'packages/inkling/src/styles/index.css',
    ]
    expectLivePaths(requiredSheets, 'the sheets that must declare a @source')
    expect([...seen]).toEqual(expect.arrayContaining(requiredSheets))
  })

  it('locks each web partial to its required scan set', () => {
    expectLivePaths(Object.keys(WEB_PARTIAL_REQUIRED_SOURCES), 'WEB_PARTIAL_REQUIRED_SOURCES')
    for (const [file, required] of Object.entries(WEB_PARTIAL_REQUIRED_SOURCES)) {
      const source = readRaw(file)
      const declared = [...source.matchAll(/@source\s+['"]([^'"]+)['"]/g)].map((match) => match[1]).sort()
      expect(declared, file).toEqual([...required].sort())

      const partialDir = resolve(REPO_ROOT, posixDirname(file))
      for (const entry of required) {
        expect(existsSync(resolve(partialDir, entry.split('*')[0]!)), `${file}: ${entry}`).toBe(true)
      }
    }
  })

  it('keeps the admin compilation on the kobato root route as the single eager document entry', () => {
    const rootOccurrences = importsOf('apps/kobato/src/root.tsx')
    expect(
      rootOccurrences.some(
        (occurrence) => occurrence.kind === 'side-effect' && occurrence.specifier === '@/styles/admin.css',
      ),
    ).toBe(true)
    expect(
      rootOccurrences.some(
        (occurrence) => occurrence.kind === 'dynamic' && occurrence.specifier === '@/styles/admin.css',
      ),
    ).toBe(false)
  })

  it('terminates every directive at-rule (an unterminated prelude silently swallows the next directive)', () => {
    for (const { sourceRoot } of SOURCE_ROOTS) {
      for (const file of walkFiles(sourceRoot, { extensions: CSS_EXTENSION })) {
        const lines = readRaw(file).split('\n')
        lines.forEach((line, index) => {
          const trimmed = line.trim()
          if (!/^@(?:source|import|custom-variant|plugin)\b/.test(trimmed)) {
            return
          }
          const terminated = trimmed.endsWith(';') || trimmed.endsWith('{')
          expect(
            terminated,
            `${file}:${index + 1} unterminated directive "${trimmed}" — its prelude swallows the next directive at scan time`,
          ).toBe(true)
        })
      }
    }
  })

  it('keeps the workspace on exactly one surface entry — the admin compilation', () => {
    const entries = readdirSync(resolve(REPO_ROOT, 'apps/kobato/src/styles'), { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.css'))
      .map((entry) => entry.name)
      .sort()
    expect(entries).toEqual(['admin.css'])
  })

  it('keeps the kobato and demo surface entries on their own token sheet and the shared typeset sheet', () => {
    const entries = {
      'apps/kobato/src/styles/admin.css': '../ui/design/styles',
      'apps/inkling-demo/src/styles/public.css': '.',
    }
    for (const [file, sheets] of Object.entries(entries)) {
      const source = readRaw(file)
      expect(
        source,
        `${file}: the surface's token sheet is the document's only token emission, imported non-reference`,
      ).toContain(`@import '${sheets}/tailwind.css';`)
      expect(source, `${file}: the typeset sheet rides the surface compile`).toContain(
        "@import '../../../../packages/sdk/src/styles/typeset.css';",
      )
      expect(source, `${file}: no reference import survives the design-system merge`).not.toContain(' reference;')
      const tokenSheet = readRaw(`${posixDirname(file)}/${sheets}/tailwind.css`)
      expect(
        /^@import '@kobato\/sdk\/styles\/base-defaults\.css';$/m.test(tokenSheet),
        `${file}: must emit the base default after its own preflight or the sheet turns bordered elements black`,
      ).toBe(true)
    }
  })

  it('keeps the sayaka surface entry on its own token sheet and the shared typeset sheet', () => {
    const source = readRaw('apps/sayaka/src/styles/public.css')
    expect(
      source,
      'the forked token sheet is the only token emission on the public document, so it is imported non-reference',
    ).toMatch(/^@import '\.\.\/ui\/design\/styles\/tokens\.css';$/m)
    expect(source).toContain("@import '../../../../packages/sdk/src/styles/typeset.css';")
    expect(
      /^@import '@kobato\/sdk\/styles\/base-defaults\.css';$/m.test(
        readRaw('apps/sayaka/src/ui/design/styles/tokens.css'),
      ),
      'sayaka: must emit the base default after its own preflight or the sheet turns bordered elements black',
    ).toBe(true)
    expect(source).not.toContain('@/ui/design/styles')
  })

  it('keeps source partials free of their own Tailwind compile', () => {
    expectLivePaths(
      SOURCE_PARTIALS.map(({ file }) => file),
      'SOURCE_PARTIALS',
    )
    for (const { file } of SOURCE_PARTIALS) {
      const source = readRaw(file)

      expect(source, file).not.toContain(`@import 'tailwindcss'`)

      expect(source, file).not.toContain('@custom-variant')
    }
  })

  it('keeps modules from importing source partials directly', () => {
    for (const { sourceRoot } of SOURCE_ROOTS) {
      for (const file of walkFiles(sourceRoot, { extensions: MODULE_EXTENSIONS })) {
        const occurrences = importsOf(file)
        for (const { specifier } of SOURCE_PARTIALS) {
          expect(
            occurrences.some((occurrence) => occurrence.specifier.includes(specifier)),
            `${file}: ${specifier}`,
          ).toBe(false)
        }
      }
    }
  })
  it('pins shared card compile tokens to the UI runtime contract', () => {
    const shared = readRaw('packages/sdk/src/styles/cards.css')
    const tokenSheets = [
      readRaw('apps/kobato/src/ui/design/styles/tailwind.css'),
      readRaw('apps/sayaka/src/ui/design/styles/tokens.css'),
    ]
    for (const match of shared.matchAll(/^\s*(--color-[\w-]+:\s*var\(--[\w-]+\));/gm)) {
      for (const sheet of tokenSheets) {
        expect(sheet).toContain(match[1])
      }
    }
  })
})
