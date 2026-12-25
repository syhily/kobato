import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { expectLivePaths, pathExists, walkFiles } from '@tests/arch/repo-files'
import { importDeclarations, importsOf, specifiersOf, type ImportOccurrence } from '@tests/arch/repo-imports'
import { describe, expect, it } from 'vitest'

const SCANNED_EXTENSIONS: readonly string[] = ['.ts', '.tsx']

const INKLING_SRC_ROOT = 'packages/inkling/src'
const HOST_EDITOR_TREE = 'apps/kobato/src/ui/editor'

const LADDER_FILES = [
  'packages/inkling/src/components/InklingEditor.tsx',
  'packages/inkling/src/components/InklingHostComposer.tsx',
] as const

const LADDER_ENTRY_SPECIFIERS = [
  '@kobato/inkling/components/InklingEditor',
  '@kobato/inkling/components/InklingHostComposer',
] as const

const RUNG_SPECIFIER =
  /^@kobato\/inkling\/components\/Inkling(?:HostComposer|Editor|Surface|ComposableEditor|Composer)$/
const FALLBACK_COMPOSER_FILE = /\/InklingComposer\.[^.]+$/
const LADDER_RUNG_SPECIFIER = /^@kobato\/inkling\/components\/Inkling(?:HostComposer|Editor)$/
const RELATIVE_LADDER_RUNG_SPECIFIER = /(?:^|\/)Inkling(?:HostComposer|Editor)$/

interface ScannedSource {
  readonly file: string
  readonly occurrences: readonly ImportOccurrence[]
}

function rungSpecifiers(occurrences: readonly ImportOccurrence[]): string[] {
  return [
    ...new Set(
      occurrences.map((occurrence) => occurrence.specifier).filter((specifier) => RUNG_SPECIFIER.test(specifier)),
    ),
  ].sort()
}

function offLadderSpecifiers(occurrences: readonly ImportOccurrence[]): string[] {
  return rungSpecifiers(occurrences).filter(
    (specifier) => !testFixture<readonly string[]>(LADDER_ENTRY_SPECIFIERS).includes(specifier),
  )
}

function fallbackComposerFiles(files: readonly string[]): string[] {
  return files.filter((file) => FALLBACK_COMPOSER_FILE.test(file)).sort()
}

function ladderRungReexports(occurrences: readonly ImportOccurrence[]): string[] {
  const specifiers: string[] = []
  for (const occurrence of occurrences) {
    const specifier = occurrence.specifier
    if (occurrence.kind !== 're-export') {
      continue
    }
    if (LADDER_RUNG_SPECIFIER.test(specifier)) {
      specifiers.push(specifier)
    } else if (specifier.startsWith('.') && RELATIVE_LADDER_RUNG_SPECIFIER.test(specifier)) {
      specifiers.push(specifier)
    }
  }
  return [...new Set(specifiers)].sort()
}

function barrelReexportSites(entries: readonly ScannedSource[]): string[] {
  return entries
    .filter((entry) => !testFixture<readonly string[]>(LADDER_FILES).includes(entry.file))
    .flatMap((entry) =>
      ladderRungReexports(entry.occurrences).map((specifier) => `${entry.file} re-exports editor rung '${specifier}'`),
    )
    .sort()
}

describe('arch: the inkling editor host ladder', () => {
  it('pins the ladder rungs and the host tree it governs to live paths', () => {
    expectLivePaths([...LADDER_FILES, HOST_EDITOR_TREE], 'the host ladder files')
    const hostFiles = walkFiles(HOST_EDITOR_TREE, { extensions: SCANNED_EXTENSIONS })
    expect(hostFiles.length, 'the host editor tree scan must not come back empty').toBeGreaterThan(0)
    expect(
      hostFiles.filter((file) =>
        specifiersOf(file).some((specifier) =>
          testFixture<readonly string[]>(LADDER_ENTRY_SPECIFIERS).includes(specifier),
        ),
      ),
      'the ladder rungs must be mounted somewhere in the host editor tree',
    ).toEqual(['apps/kobato/src/ui/editor/PageBodyEditor.tsx'])
  })

  it('no inkling module beside the two rungs re-exports them — no barrel can come back', () => {
    const entries = walkFiles(INKLING_SRC_ROOT, { extensions: SCANNED_EXTENSIONS }).map((file) => ({
      file,
      occurrences: importsOf(file),
    }))
    expect(entries.length, 'the inkling src scan must not come back empty').toBeGreaterThan(0)
    expect(barrelReexportSites(entries)).toEqual([])
  })

  it('the deleted DEFAULT_NODES fallback composer leaves no file under packages/inkling/src', () => {
    expect(fallbackComposerFiles(walkFiles(INKLING_SRC_ROOT, { extensions: SCANNED_EXTENSIONS }))).toEqual([])
    expect(pathExists('packages/inkling/src/components/InklingComposer.tsx')).toBe(false)
  })

  it('the workspace editor tree reaches the rungs only through the pinned deep-path pair', () => {
    const offenders = walkFiles(HOST_EDITOR_TREE, { extensions: SCANNED_EXTENSIONS }).flatMap((file) =>
      offLadderSpecifiers(importsOf(file)).map((specifier) => `${file} imports editor rung '${specifier}'`),
    )
    expect(offenders).toEqual([])
  })

  it('tripwire: the rung classifier sees every composer-family specifier and nothing else', () => {
    expect(
      rungSpecifiers(
        importDeclarations(
          [
            "export { default as InklingSurface } from '@kobato/inkling/components/InklingSurface'",
            "export { default as InklingComposableEditor } from '@kobato/inkling/components/InklingComposableEditor'",
            "export { InklingHostProvider } from '@kobato/sdk/context/InklingHostContext'",
            "export { DEFAULT_LABELS } from '@kobato/inkling/labels/inkling-labels'",
          ].join('\n'),
        ),
      ),
    ).toEqual(['@kobato/inkling/components/InklingComposableEditor', '@kobato/inkling/components/InklingSurface'])
    expect(
      rungSpecifiers(
        importDeclarations("import InklingComposerBase from '@kobato/inkling/components/InklingComposerBase'"),
      ),
    ).toEqual([])
  })

  it('tripwire: the fallback-file classifier flags the deleted composer but not its base', () => {
    expect(
      fallbackComposerFiles([
        'packages/inkling/src/components/InklingComposer.tsx',
        'packages/inkling/src/components/InklingComposer.js',
        'packages/inkling/src/components/InklingComposerBase.tsx',
        'packages/inkling/src/components/InklingHostComposer.tsx',
      ]),
    ).toEqual([
      'packages/inkling/src/components/InklingComposer.js',
      'packages/inkling/src/components/InklingComposer.tsx',
    ])
  })

  it('tripwire: a rung re-export in another module is flagged while rungs, imports, and non-editor re-exports are not', () => {
    const relativeRungSpecifier = ['.', '/InklingEditor'].join('')
    expect(
      barrelReexportSites([
        {
          file: 'packages/inkling/src/whatever.ts',
          occurrences: importDeclarations(
            [
              "export { default as InklingHostComposer } from '@kobato/inkling/components/InklingHostComposer'",
              "export { default as InklingEditor } from '@kobato/inkling/components/InklingEditor'",
              "export type { InklingHostComposerProps } from '@kobato/inkling/components/InklingHostComposer'",
            ].join('\n'),
          ),
        },
        {
          file: 'packages/inkling/src/relative.ts',
          occurrences: importDeclarations(`export { default as InklingEditor } from '${relativeRungSpecifier}'`),
        },
      ]),
    ).toEqual([
      "packages/inkling/src/relative.ts re-exports editor rung './InklingEditor'",
      "packages/inkling/src/whatever.ts re-exports editor rung '@kobato/inkling/components/InklingEditor'",
      "packages/inkling/src/whatever.ts re-exports editor rung '@kobato/inkling/components/InklingHostComposer'",
    ])
    expect(
      barrelReexportSites([
        {
          file: 'packages/inkling/src/components/InklingHostComposer.tsx',
          occurrences: importDeclarations(
            "export { default as InklingHostComposer } from '@kobato/inkling/components/InklingHostComposer'",
          ),
        },
        {
          file: 'packages/inkling/src/host-cards/index.ts',
          occurrences: importDeclarations("export { CardChrome } from '@kobato/inkling/host-cards'"),
        },
        {
          file: 'packages/inkling/src/consumer.ts',
          occurrences: importDeclarations(
            [
              "import InklingEditor from '@kobato/inkling/components/InklingEditor'",
              "import InklingHostComposer from '@kobato/inkling/components/InklingHostComposer'",
            ].join('\n'),
          ),
        },
      ]),
    ).toEqual([])
  })

  it('tripwire: an off-ladder rung import is reported while the pinned pair and non-rung inkling imports are not', () => {
    expect(
      offLadderSpecifiers(
        importDeclarations(
          [
            "import InklingSurface from '@kobato/inkling/components/InklingSurface'",
            "import InklingComposableEditor from '@kobato/inkling/components/InklingComposableEditor'",
            "import { InklingHostProvider } from '@kobato/sdk/context/InklingHostContext'",
          ].join('\n'),
        ),
      ),
    ).toEqual(['@kobato/inkling/components/InklingComposableEditor', '@kobato/inkling/components/InklingSurface'])
    expect(
      offLadderSpecifiers(
        importDeclarations(
          [
            "import InklingEditor from '@kobato/inkling/components/InklingEditor'",
            "import InklingHostComposer from '@kobato/inkling/components/InklingHostComposer'",
            "import { useEditorSurface } from '@kobato/inkling/hooks/use-editor-surface'",
            "import '@kobato/inkling/styles/index.css'",
          ].join('\n'),
        ),
      ),
    ).toEqual([])
  })
})
