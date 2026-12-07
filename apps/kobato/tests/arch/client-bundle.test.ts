import { expectLivePaths, readRaw, walkFiles } from '@tests/arch/repo-files'
import { importDeclarations, importsOf, isHoistedImport, type ImportOccurrence } from '@tests/arch/repo-imports'
import { describe, expect, it } from 'vitest'

const SCANNED_EXTENSIONS: readonly string[] = ['.ts', '.tsx']

const CLIENT_LAYERS = [
  'apps/kobato/src/ui',
  'apps/kobato/src/document',
  'apps/kobato/src/lib',
  'apps/kobato/src/ui/design',
  'apps/kobato/src/routes',
  'apps/sayaka/src/document',
  'apps/sayaka/src/routes',
  'apps/sayaka/src/ui',
  'apps/sayaka/src/rum',
  'packages/api/src/contracts',
  'packages/sdk/src/browser',
  'packages/sdk/src/document',
  'packages/api/src/floor/catalog/seo',
  'packages/api/src/floor/sanitize',
  'packages/document/src/headless',
  'packages/inkling/src/host-cards',
  'packages/sdk/src/cards',
  'packages/sdk/src/context',
  'packages/inkling/src/hooks',
  'packages/inkling/src/labels',
  'packages/inkling/src/components',
  'packages/api/src/floor/assets',
  'packages/api/src/floor/auth',
  'packages/api/src/floor/i18n',
  'packages/api/src/floor/lexical',
  'packages/api/src/floor/settings',
  'packages/api/src/floor/utils',
]

const NODE_BUILTINS = [
  'assert',
  'async_hooks',
  'buffer',
  'child_process',
  'cluster',
  'console',
  'constants',
  'crypto',
  'dgram',
  'diagnostics_channel',
  'dns',
  'domain',
  'events',
  'fs',
  'http',
  'http2',
  'https',
  'inspector',
  'module',
  'net',
  'os',
  'path',
  'perf_hooks',
  'process',
  'punycode',
  'querystring',
  'readline',
  'repl',
  'stream',
  'string_decoder',
  'sys',
  'timers',
  'tls',
  'trace_events',
  'tty',
  'url',
  'util',
  'v8',
  'vm',
  'wasi',
  'worker_threads',
  'zlib',
]

interface NodeOnlyPackage {
  name: string
  reason: string
  allowedIn?: readonly string[]
}

const NODE_ONLY_PACKAGES: readonly NodeOnlyPackage[] = [
  {
    name: 'jsdom',
    reason: 'server-side DOM for the sanitize engine and inkling headless projections',
    allowedIn: ['packages/api/src/floor/sanitize/engine.node.ts'],
  },
  { name: 'shiki', reason: 'server-side syntax highlighting' },
  { name: 'katex', reason: 'server-side math rendering' },
  { name: 'pinyin-pro', reason: '~150KB CJK tables, server-side slug romanisation' },
  { name: 'pg', reason: 'data-pump script only (devDependency)' },
  { name: 'drizzle-orm', reason: 'data layer, server-only' },
  { name: 'nodemailer', reason: 'mail delivery, server-only' },
  { name: 'bcryptjs', reason: 'auth hashing, server-only' },
  { name: 'sharp', reason: 'native binary, ssr-external' },
  { name: '@napi-rs/canvas', reason: 'native binary, ssr-external' },
  { name: '@duckdb/node-api', reason: 'native binary, ssr-external' },
  { name: 'feed', reason: 'feed generation, server-only' },
  { name: 'fast-xml-parser', reason: 'XML parsing, server-only' },
  { name: 'lunar-typescript', reason: 'server-side calendar computation' },
]

const WARMUP_SRC_ROOT = 'packages/warmup/src'

const WARMUP_NON_BROWSER_FILES: readonly string[] = [
  'packages/warmup/src/client-manifest.ts',
  'packages/warmup/src/manifest-reader.ts',
  'packages/warmup/src/plugin.ts',
]

function warmupBrowserFiles(): string[] {
  return walkFiles(WARMUP_SRC_ROOT, { extensions: SCANNED_EXTENSIONS }).filter(
    (file) => !WARMUP_NON_BROWSER_FILES.includes(file),
  )
}

function isNodeBuiltin(specifier: string): boolean {
  if (specifier.startsWith('node:')) {
    return true
  }
  return NODE_BUILTINS.some((name) => specifier === name || specifier.startsWith(`${name}/`))
}

function findNodeOnlyPackage(specifier: string): NodeOnlyPackage | undefined {
  return NODE_ONLY_PACKAGES.find((pkg) => specifier === pkg.name || specifier.startsWith(`${pkg.name}/`))
}

function nodeOnlyViolationsIn(occurrences: readonly ImportOccurrence[], rel: string): string[] {
  const violations: string[] = []
  for (const occurrence of occurrences) {
    if (!occurrence.value) {
      continue
    }
    const specifier = occurrence.specifier
    if (isNodeBuiltin(specifier)) {
      violations.push(`${rel} imports node builtin '${specifier}' — node-only imports cannot ship in the client bundle`)
      continue
    }
    const pkg = findNodeOnlyPackage(specifier)
    if (pkg && !(pkg.allowedIn ?? []).includes(rel)) {
      violations.push(
        `${rel} imports node-only package '${specifier}' (${pkg.reason}) — not allowed in the client bundle`,
      )
    }
  }
  return violations
}

function collectViolations(rootDir: string): string[] {
  return walkFiles(rootDir, { extensions: SCANNED_EXTENSIONS, missing: 'skip' })
    .flatMap((rel) => nodeOnlyViolationsIn(importsOf(rel), rel))
    .sort()
}

describe('client bundle guard', () => {
  it('scans live trees and pins its exemption rows to files that exist', () => {
    expectLivePaths(CLIENT_LAYERS, 'CLIENT_LAYERS')
    expectLivePaths(
      NODE_ONLY_PACKAGES.flatMap((pkg) => pkg.allowedIn ?? []),
      'the allowedIn rows of NODE_ONLY_PACKAGES',
    )
    expectLivePaths([...WARMUP_NON_BROWSER_FILES], 'WARMUP_NON_BROWSER_FILES')
  })

  for (const layer of CLIENT_LAYERS) {
    it(`${layer}/ ships no node-only imports to the browser`, () => {
      expect(collectViolations(layer)).toEqual([])
    })
  }

  it('packages/warmup/src ships no node-only imports in its browser runtime — only its build-time files may touch node', () => {
    const scanned = warmupBrowserFiles()
    expect(scanned.length, 'the warmup browser runtime scan must not come back empty').toBeGreaterThan(0)
    expect(scanned.flatMap((rel) => nodeOnlyViolationsIn(importsOf(rel), rel)).sort()).toEqual([])
  })

  it('tripwire: reports banned value imports with file, specifier and reason', () => {
    const violations = nodeOnlyViolationsIn(
      importDeclarations(
        [
          "import { readFileSync } from 'node:fs'",
          "import nodemailer from 'nodemailer'",
          "import 'drizzle-orm'",
          "export const load = () => import('shiki')",
          'export const x = () => readFileSync(String(nodemailer))',
        ].join('\n'),
      ),
      'leak.ts',
    )
    expect(violations).toHaveLength(4)
    for (const specifier of ['node:fs', 'nodemailer', 'drizzle-orm', 'shiki']) {
      expect(
        violations.some((v) => v.includes('leak.ts') && v.includes(`'${specifier}'`)),
        `expected a violation naming leak.ts and '${specifier}'`,
      ).toBe(true)
    }
  })

  it('tripwire: type-only imports of denied specifiers are ignored', () => {
    expect(
      nodeOnlyViolationsIn(
        importDeclarations("import type { Options } from 'nodemailer'\nexport type { Options }"),
        'types-only.ts',
      ),
    ).toEqual([])
  })
})

interface ServerOnlyImportRule {
  label: string
  patterns: readonly RegExp[]
  owners: readonly string[]
}
function serverOnlyImportViolationsIn(
  sources: readonly { rel: string; occurrences: readonly ImportOccurrence[] }[],
  rule: ServerOnlyImportRule,
): string[] {
  const violations: string[] = []
  for (const { rel, occurrences } of sources) {
    if (rule.owners.includes(rel)) {
      continue
    }
    for (const occurrence of occurrences) {
      if (occurrence.value && rule.patterns.some((pattern) => pattern.test(occurrence.specifier))) {
        violations.push(`${rel} value-imports ${rule.label} '${occurrence.specifier}'`)
      }
    }
  }
  return violations.sort()
}

const I18N_SCANNED_ROOTS = [
  'apps/kobato/src/ui',
  'apps/kobato/src/document',
  'apps/kobato/src/lib',
  'apps/sayaka/src/document',
  'apps/sayaka/src/routes',
  'apps/sayaka/src/ui',
  'apps/kobato/src/ui/design',
  'apps/kobato/src/routes',
  'packages/api/src/contracts',
  'packages/sdk/src/browser',
  'packages/api/src/floor/catalog/seo',
  'packages/api/src/floor/sanitize',
  'packages/inkling/src',
  'packages/api/src/floor/assets',
  'packages/api/src/floor/auth',
  'packages/api/src/floor/i18n',
  'packages/api/src/floor/lexical',
  'packages/api/src/floor/settings',
  'packages/api/src/floor/utils',
]

const I18N_SCANNED_ROOT_FILES = ['apps/kobato/src/root.tsx', 'apps/sayaka/src/root.tsx']

function collectScannedSources(): { rel: string; occurrences: readonly ImportOccurrence[] }[] {
  return [
    ...I18N_SCANNED_ROOTS.flatMap((root) => walkFiles(root, { extensions: SCANNED_EXTENSIONS, missing: 'skip' })),
    ...I18N_SCANNED_ROOT_FILES,
    ...warmupBrowserFiles(),
  ].map((rel) => ({ rel, occurrences: importsOf(rel) }))
}

const I18N_CATALOG_RULE: ServerOnlyImportRule = {
  label: 'server-only i18n module',

  patterns: [
    /(^|\/)i18n\/catalog(\.ts)?$/,
    /(^|\/)i18n\/messages\//,
    /^\.\/messages\//,
    /(^|\/)server\/infra\/i18n(\.ts)?$/,
  ],
  owners: ['packages/api/src/floor/i18n/catalog.ts'],
}

function collectI18nViolations(
  sources: readonly { rel: string; occurrences: readonly ImportOccurrence[] }[],
): string[] {
  return serverOnlyImportViolationsIn(sources, I18N_CATALOG_RULE)
}

describe('i18n bundle boundary', () => {
  it('scans live roots and pins its owner exemptions to files that exist', () => {
    expectLivePaths(I18N_SCANNED_ROOTS, 'I18N_SCANNED_ROOTS')
    expectLivePaths(I18N_SCANNED_ROOT_FILES, 'I18N_SCANNED_ROOT_FILES')
    expectLivePaths(I18N_CATALOG_RULE.owners, 'the I18N catalog rule owners')
    expectLivePaths(INKLING_LABEL_RULE.owners, 'the Inkling label rule owners')
  })

  it('client layers and the root route never value-import the catalogs or the server translator', () => {
    expect(collectI18nViolations(collectScannedSources())).toEqual([])
  })
  it('tripwire: reports catalog/translator value imports and ignores type-only ones', () => {
    const violations = collectI18nViolations([
      {
        rel: 'leak.ts',
        occurrences: importDeclarations(
          [
            "import { uiMessagesFor } from '@kobato/api/floor/i18n/catalog'",
            "import { uiMessagesZhCN } from '@kobato/api/floor/i18n/messages/ui/zh-CN'",
            "import { createServerTranslator } from '@kobato/server/infra/i18n'",
            'export const send = () => import("@kobato/api/floor/i18n/catalog")',
          ].join('\n'),
        ),
      },
      {
        rel: 'types-only.ts',
        occurrences: importDeclarations(
          [
            "import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'",
            'export type Id = UiMessageId',
          ].join('\n'),
        ),
      },
    ])
    expect(violations).toHaveLength(4)
    for (const specifier of [
      '@kobato/api/floor/i18n/catalog',
      '@kobato/api/floor/i18n/messages/ui/zh-CN',
      '@kobato/server/infra/i18n',
    ]) {
      expect(
        violations.some((v) => v.includes('leak.ts') && v.includes(`'${specifier}'`)),
        `expected a violation naming leak.ts and '${specifier}'`,
      ).toBe(true)
    }
    expect(violations.some((v) => v.includes('types-only.ts'))).toBe(false)
  })
})

const INKLING_LABEL_RULE: ServerOnlyImportRule = {
  label: 'server-only Inkling label module',

  patterns: [
    /(^|\/)i18n\/inkling-labels(\.ts)?$/,

    /(^|\/)i18n\/inkling-labels\//,
    /^\.\/inkling-labels\//,
  ],
  owners: [
    'packages/api/src/floor/i18n/inkling-labels.ts',

    'packages/inkling/src/labels/load-inkling-labels.ts',
  ],
}

const INKLING_LABEL_LOADER = 'packages/inkling/src/labels/load-inkling-labels.ts'
const ROOT_LABEL_READER = 'apps/kobato/src/ui/shared/use-inkling-labels.ts'
const DOCUMENT_LABEL_READER = 'apps/kobato/src/ui/design/lib/use-document-labels.ts'

function isLabelTableSpecifier(specifier: string): boolean {
  return INKLING_LABEL_RULE.patterns.some((pattern) => pattern.test(specifier))
}

function labelTableSpecifiers(occurrences: readonly ImportOccurrence[]): string[] {
  return occurrences
    .filter(
      (occurrence) => isHoistedImport(occurrence) && occurrence.value && isLabelTableSpecifier(occurrence.specifier),
    )
    .map((occurrence) => occurrence.specifier)
}

function dynamicallyImportsLabelTable(occurrences: readonly ImportOccurrence[], locale: string): boolean {
  const specifier = `@kobato/api/floor/i18n/inkling-labels/${locale}`
  return occurrences.some(
    (occurrence) => occurrence.kind === 'dynamic' && occurrence.value && occurrence.specifier === specifier,
  )
}

describe('inkling label bundle boundary', () => {
  it('client layers and the root route never value-import an Inkling label table', () => {
    expect(serverOnlyImportViolationsIn(collectScannedSources(), INKLING_LABEL_RULE)).toEqual([])
  })

  it('the client loader reaches the tables only through per-locale dynamic imports', () => {
    const loaderOccurrences = importsOf(INKLING_LABEL_LOADER)
    expect(labelTableSpecifiers(loaderOccurrences)).toEqual([])
    for (const locale of ['en-US', 'zh-CN', 'zh-HK', 'zh-TW']) {
      expect(dynamicallyImportsLabelTable(loaderOccurrences, locale)).toBe(true)
    }
  })

  it('the workspace label hook reads the document-shell payload and never a table or the route loader', () => {
    const hookSource = readRaw(ROOT_LABEL_READER)
    const hookOccurrences = importsOf(ROOT_LABEL_READER)
    expect(
      hookOccurrences.some(
        (occurrence) => occurrence.kind === 'static' && occurrence.specifier === '@/ui/design/lib/use-document-labels',
      ),
    ).toBe(true)
    expect(hookOccurrences.some((occurrence) => occurrence.specifier === 'react-router')).toBe(false)
    expect(hookSource).not.toContain('useRouteLoaderData')
    expect(labelTableSpecifiers(hookOccurrences)).toEqual([])

    const documentSource = readRaw(DOCUMENT_LABEL_READER)
    expect(documentSource).not.toContain('useRouteLoaderData')
    const documentOccurrences = importsOf(DOCUMENT_LABEL_READER)
    expect(
      documentOccurrences.some(
        (occurrence) =>
          occurrence.kind === 'static' && occurrence.specifier === '@kobato/sdk/document/document-facts-context',
      ),
    ).toBe(true)
    expect(labelTableSpecifiers(documentOccurrences)).toEqual([])
  })

  it('tripwire: reports a table import and ignores the type-only key import', () => {
    const violations = serverOnlyImportViolationsIn(
      [
        {
          rel: 'leak.ts',
          occurrences: importDeclarations(
            [
              "import { kobatoInklingLabelsZhTW } from '@kobato/api/floor/i18n/inkling-labels/zh-TW'",
              "import { inklingLabelsFor } from '@kobato/api/floor/i18n/inkling-labels'",
              "import { kobatoInklingLabelsZhCN } from './i18n/inkling-labels/zh-CN'",
              'export const load = () => import("@kobato/api/floor/i18n/inkling-labels/zh-HK")',
              'export const label = () => [kobatoInklingLabelsZhTW, inklingLabelsFor, kobatoInklingLabelsZhCN]',
            ].join('\n'),
          ),
        },
        {
          rel: 'types-only.ts',
          occurrences: importDeclarations(
            [
              "import type { KobatoInklingLabelKey } from '@kobato/api/floor/i18n/inkling-labels/en-US'",
              'export type Key = KobatoInklingLabelKey',
            ].join('\n'),
          ),
        },
      ],
      INKLING_LABEL_RULE,
    )
    expect(violations).toHaveLength(4)
    for (const specifier of [
      '@kobato/api/floor/i18n/inkling-labels/zh-TW',
      '@kobato/api/floor/i18n/inkling-labels',
      './i18n/inkling-labels/zh-CN',
      '@kobato/api/floor/i18n/inkling-labels/zh-HK',
    ]) {
      expect(
        violations.some((v) => v.includes('leak.ts') && v.includes(`'${specifier}'`)),
        `expected a violation naming leak.ts and '${specifier}'`,
      ).toBe(true)
    }
    expect(violations.some((v) => v.includes('types-only.ts'))).toBe(false)
  })

  it('tripwire: the label-table classifier flags hoisted and re-exported tables and ignores type-only and dynamic ones', () => {
    const occurrences = importDeclarations(
      [
        "import { kobatoInklingLabelsZhCN } from '@kobato/api/floor/i18n/inkling-labels/zh-CN'",
        "export { kobatoInklingLabelsZhTW } from '@kobato/api/floor/i18n/inkling-labels/zh-TW'",
        "import type { KobatoInklingLabelKey } from '@kobato/api/floor/i18n/inkling-labels/en-US'",
        "export const load = () => import('@kobato/api/floor/i18n/inkling-labels/zh-HK')",
      ].join('\n'),
    )
    expect(labelTableSpecifiers(occurrences)).toEqual([
      '@kobato/api/floor/i18n/inkling-labels/zh-CN',
      '@kobato/api/floor/i18n/inkling-labels/zh-TW',
    ])
    expect(dynamicallyImportsLabelTable(occurrences, 'zh-HK')).toBe(true)
  })
})
