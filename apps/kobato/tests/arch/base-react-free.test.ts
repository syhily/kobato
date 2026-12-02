import { REPO_PACKAGES } from '@tests/arch/workspace-packages'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const PROJECT_ROOT = process.cwd()

const API_SRC_ROOT = join(PROJECT_ROOT, 'packages/api/src')
const SDK_SRC_ROOT = join(PROJECT_ROOT, 'packages/sdk/src')
const SDK_BROWSER_ASSEMBLY_ROOT = join(SDK_SRC_ROOT, 'browser')
const SDK_TESTING_KIT_ROOT = join(SDK_SRC_ROOT, 'testing')
const sdkNonBrowserFiles = listSourceFiles(SDK_SRC_ROOT).filter(
  (filePath) => !isInside(SDK_BROWSER_ASSEMBLY_ROOT, filePath),
)
const sdkRuntimeFiles = sdkNonBrowserFiles.filter((filePath) => !isInside(SDK_TESTING_KIT_ROOT, filePath))
const DEFAULT_FETCH_ADAPTERS = new Set([
  'packages/api/src/client/create-client.ts',
  'packages/api/src/client/create-server-client.ts',
])
const WORKSPACE_SRC_ROOTS = REPO_PACKAGES.map((pkg) => join(PROJECT_ROOT, pkg.dir, 'src')).filter((srcDir) =>
  existsSync(srcDir),
)
const NON_BROWSER_CONSUMER_ROOTS = ['packages/server/src', 'packages/db/src'].map((dir) => join(PROJECT_ROOT, dir))

function walk(dir: string, callback: (filePath: string) => void): void {
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry)
    const stat = statSync(fullPath)
    if (stat.isDirectory()) {
      walk(fullPath, callback)
    } else if (stat.isFile() && (entry.endsWith('.ts') || entry.endsWith('.tsx'))) {
      callback(fullPath)
    }
  }
}

function listSourceFiles(root: string): string[] {
  const files: string[] = []
  walk(root, (filePath) => files.push(filePath))
  return files
}

function isInside(root: string, filePath: string): boolean {
  const rel = relative(root, filePath)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

const apiSourceFiles = listSourceFiles(API_SRC_ROOT)
const apiUiRuntimeFreeFiles = apiSourceFiles

const sourceFiles: string[] = [...apiUiRuntimeFreeFiles]

function relativePath(absolutePath: string): string {
  return relative(PROJECT_ROOT, absolutePath).replace(/\\/g, '/')
}

function isTypeOnlyImportClause(clause: string): boolean {
  const trimmed = clause.trim()
  if (trimmed.startsWith('type ') || trimmed.startsWith('type{')) {
    return true
  }
  const braceMatch = /^\{([^}]*)\}$/.exec(trimmed)
  if (braceMatch === null) {
    return false
  }
  const bindings = braceMatch[1]!
    .split(',')
    .map((binding) => binding.trim())
    .filter((binding) => binding !== '')
  return bindings.length > 0 && bindings.every((binding) => binding.startsWith('type '))
}

function collectRuntimeImportSpecifiers(source: string): string[] {
  const specifiers: string[] = []
  const fromRegex = /import\s+([^'"]*?)\s+from\s+['"]([^'"]+)['"]/g
  let match: RegExpExecArray | null
  while ((match = fromRegex.exec(source)) !== null) {
    if (!isTypeOnlyImportClause(match[1] ?? '')) {
      specifiers.push(match[2]!)
    }
  }
  const sideEffectRegex = /import\s+['"]([^'"]+)['"]/g
  while ((match = sideEffectRegex.exec(source)) !== null) {
    specifiers.push(match[1]!)
  }
  const dynamicRegex = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  while ((match = dynamicRegex.exec(source)) !== null) {
    specifiers.push(match[1]!)
  }
  return specifiers
}

function collectImportSpecifiers(source: string): string[] {
  const specifiers: string[] = []
  let match: RegExpExecArray | null
  const fromRegex =
    /import\s+(?:type\s+)?(?:[\w$]+\s*,\s*)?(?:\{[^}]*\}|\*\s+as\s+[\w$]+)?(?:[\w$]+)?\s+from\s+['"]([^'"]+)['"]/g
  while ((match = fromRegex.exec(source)) !== null) {
    specifiers.push(match[1]!)
  }
  const sideEffectRegex = /import\s+['"]([^'"]+)['"]/g
  while ((match = sideEffectRegex.exec(source)) !== null) {
    specifiers.push(match[1]!)
  }
  const dynamicRegex = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  while ((match = dynamicRegex.exec(source)) !== null) {
    specifiers.push(match[1]!)
  }
  const exportFromRegex = /export\s+(?:type\s+)?(?:\{[^}]*\}|\*\s+as\s+[\w$]+|\*)\s+from\s+['"]([^'"]+)['"]/g
  while ((match = exportFromRegex.exec(source)) !== null) {
    specifiers.push(match[1]!)
  }
  return specifiers
}

function isReactSpecifier(specifier: string): boolean {
  return (
    specifier === 'react' ||
    specifier === 'react-dom' ||
    specifier.startsWith('react/') ||
    specifier.startsWith('react-dom/')
  )
}

function isPackageOrSubpath(specifier: string, pkg: string): boolean {
  return specifier === pkg || specifier.startsWith(`${pkg}/`)
}

function importViolations(files: readonly string[], matches: (specifier: string) => boolean): string[] {
  const violations: string[] = []
  for (const filePath of files) {
    for (const specifier of collectImportSpecifiers(readFileSync(filePath, 'utf8'))) {
      if (matches(specifier)) {
        violations.push(`${relativePath(filePath)} -> ${specifier}`)
      }
    }
  }
  return violations
}

const contractsFiles: string[] = []
walk(join(PROJECT_ROOT, 'packages/api/src/contracts'), (filePath) => contractsFiles.push(filePath))

describe('arch: the api SDK is UI-runtime-free end to end', () => {
  it('has no .tsx source files', () => {
    const tsxFiles = sourceFiles.filter((filePath) => filePath.endsWith('.tsx'))
    expect(
      tsxFiles.map(relativePath),
      `React components found in the api SDK (move them to apps/kobato/src/ui):\n${tsxFiles.map(relativePath).join('\n')}`,
    ).toEqual([])
  })

  it('never imports react / react-dom (value or type)', () => {
    const violations = importViolations(sourceFiles, isReactSpecifier)
    expect(violations, `react imports found in the api SDK:\n${violations.join('\n')}`).toEqual([])
  })
})

const GLOBAL_THIS_ACCESS = /globalThis\.([A-Za-z_$][\w$]*)/g
const BROWSER_GLOBAL_MEMBER_ACCESS = /\b(?:window|document|navigator|localStorage|sessionStorage)\s*\./g

function isBrowserAssemblySpecifier(specifier: string): boolean {
  return isPackageOrSubpath(specifier, '@kobato/sdk/browser')
}

function isOrpcTanstackQueryBinding(specifier: string): boolean {
  return isPackageOrSubpath(specifier, '@orpc/tanstack-query')
}

function isTanStackReactQueryBinding(specifier: string): boolean {
  return isPackageOrSubpath(specifier, '@tanstack/react-query')
}

type ForbiddenImportRule = {
  scope: string
}

const BROWSER_HOOK_FORBIDDEN_IMPORTS: readonly ForbiddenImportRule[] = [
  { scope: '@/ui/design' },
  { scope: '@kobato/inkling' },
  { scope: '@kobato/document' },
  { scope: '@kobato/api/floor/i18n/messages' },
  { scope: '@kobato/api/floor/i18n/fallback-messages' },
  { scope: '@kobato/api/floor/i18n/inkling-labels' },
  { scope: 'react-router' },
]

function forbiddenBrowserHookImportRule(specifier: string): ForbiddenImportRule | undefined {
  return BROWSER_HOOK_FORBIDDEN_IMPORTS.find((rule) => isPackageOrSubpath(specifier, rule.scope))
}

function isForbiddenBrowserHookImport(specifier: string): boolean {
  return forbiddenBrowserHookImportRule(specifier) !== undefined
}

const BROWSER_HOOK_TRIPWIRE_CASES = [
  { file: 'ui.ts', specifier: '@/ui/design/components/button', typeOnly: false, banned: true },
  { file: 'ui-use-logout.ts', specifier: '@/ui/design/lib/use-logout', typeOnly: false, banned: true },
  { file: 'inkling-barrel.ts', specifier: '@kobato/inkling', typeOnly: false, banned: true },
  {
    file: 'comments-surface.ts',
    specifier: '@/ui/design/components/CommentMarkdownEditor',
    typeOnly: false,
    banned: true,
  },
  { file: 'inkling-headless.ts', specifier: '@kobato/document/headless/collect', typeOnly: true, banned: true },
  { file: 'i18n-messages.ts', specifier: '@kobato/api/floor/i18n/messages/ui/en-US', typeOnly: true, banned: true },
  {
    file: 'i18n-fallback-messages.ts',
    specifier: '@kobato/api/floor/i18n/fallback-messages',
    typeOnly: false,
    banned: true,
  },
  {
    file: 'i18n-inkling-labels.ts',
    specifier: '@kobato/api/floor/i18n/inkling-labels/zh-CN',
    typeOnly: false,
    banned: true,
  },
  { file: 'react-router.ts', specifier: 'react-router', typeOnly: false, banned: true },
] as const

function maskStringLiterals(source: string): string {
  const chars = source.split('')
  function blank(from: number, to: number): void {
    for (let index = from; index < to; index += 1) {
      if (chars[index] !== '\n') {
        chars[index] = ' '
      }
    }
  }
  function scanQuoted(start: number, quote: string): number {
    let index = start + 1
    while (index < source.length) {
      const char = source[index]!
      if (char === '\\') {
        index += 2
        continue
      }
      if (char === quote) {
        return index + 1
      }
      if (char === '\n') {
        return index
      }
      index += 1
    }
    return index
  }
  function scanCode(start: number): number {
    let index = start
    let depth = 0
    while (index < source.length) {
      const char = source[index]!
      if (char === '{') {
        depth += 1
      } else if (char === '}') {
        if (depth === 0) {
          return index
        }
        depth -= 1
      } else if (char === "'" || char === '"') {
        const end = scanQuoted(index, char)
        blank(index, end)
        index = end
        continue
      } else if (char === '`') {
        index = scanTemplate(index)
        continue
      }
      index += 1
    }
    return index
  }
  function scanTemplate(start: number): number {
    let chunkStart = start
    let index = start + 1
    while (index < source.length) {
      const char = source[index]!
      if (char === '\\') {
        index += 2
        continue
      }
      if (char === '`') {
        blank(chunkStart, index + 1)
        return index + 1
      }
      if (char === '$' && source[index + 1] === '{') {
        blank(chunkStart, index)
        index = scanCode(index + 2) + 1
        chunkStart = index
        continue
      }
      index += 1
    }
    blank(chunkStart, index)
    return index
  }
  scanCode(0)
  return chars.join('')
}

function ambientViolations(files: readonly string[]): string[] {
  const violations: string[] = []
  for (const filePath of files) {
    const rel = relativePath(filePath)
    const source = maskStringLiterals(readFileSync(filePath, 'utf8'))
    for (const match of source.matchAll(GLOBAL_THIS_ACCESS)) {
      if (DEFAULT_FETCH_ADAPTERS.has(rel) && match[1] === 'fetch') {
        continue
      }
      violations.push(`${rel} -> globalThis.${match[1]}`)
    }
    for (const match of source.matchAll(BROWSER_GLOBAL_MEMBER_ACCESS)) {
      violations.push(`${rel} -> ${match[0]}`)
    }
  }
  return violations.sort()
}

describe("arch: the browser assembly is the sdk's one UI-bound, ambient part — none of it stays in the api SDK", () => {
  it('holds exactly the four browser-assembly modules and the two testing-kit modules under packages/sdk/src', () => {
    const exempt = listSourceFiles(SDK_BROWSER_ASSEMBLY_ROOT).map(relativePath).sort()
    expect(exempt).toEqual([
      'packages/sdk/src/browser/client.ts',
      'packages/sdk/src/browser/orpc-query.ts',
      'packages/sdk/src/browser/query-client.ts',
      'packages/sdk/src/browser/use-notifications.ts',
    ])
    expect(listSourceFiles(SDK_TESTING_KIT_ROOT).map(relativePath).sort()).toEqual([
      'packages/sdk/src/testing/notifications.ts',
      'packages/sdk/src/testing/stub-kobato.ts',
    ])
    expect(existsSync(join(API_SRC_ROOT, 'browser')), 'the api SDK keeps no browser assembly').toBe(false)
  })

  it('imports no @orpc/tanstack-query outside the browser assembly', () => {
    expect(
      importViolations([...apiUiRuntimeFreeFiles, ...sdkNonBrowserFiles], isOrpcTanstackQueryBinding),
      'the oRPC TanStack Query binding belongs in packages/sdk/src/browser only',
    ).toEqual([])
  })

  it('imports no @tanstack/react-query outside the browser assembly and the testing kit that drives its cache', () => {
    expect(
      importViolations([...apiUiRuntimeFreeFiles, ...sdkRuntimeFiles], isTanStackReactQueryBinding),
      'TanStack Query belongs in packages/sdk/src/browser only, or in the testing kit beside it',
    ).toEqual([])
  })

  it('imports no UI package (the Inkling barrel and every entry included), no message copy, and no React Router — a browser hook takes the contract, the client, and TanStack Query only (ADR-0008 §15)', () => {
    expect(
      importViolations(listSourceFiles(SDK_BROWSER_ASSEMBLY_ROOT), isForbiddenBrowserHookImport),
      "packages/sdk/src/browser holds the contract's data hooks: never a UI package, never message copy, never a consumer's route data",
    ).toEqual([])
  })

  it('tripwire: one fixture file per entry of the ban list is reported, type-only imports included', () => {
    const fixtureRoot = mkdtempSync(join(tmpdir(), 'api-browser-hook-boundary-'))
    try {
      const provenScopes = new Set<string | undefined>()
      for (const { file, specifier, typeOnly, banned } of BROWSER_HOOK_TRIPWIRE_CASES) {
        writeFileSync(join(fixtureRoot, file), `import ${typeOnly ? 'type ' : ''}{ Probe } from '${specifier}'\n`)
        const violations = importViolations([join(fixtureRoot, file)], isForbiddenBrowserHookImport)
        expect(violations, specifier).toHaveLength(banned ? 1 : 0)
        if (banned) {
          provenScopes.add(forbiddenBrowserHookImportRule(specifier)?.scope)
        }
      }
      for (const rule of BROWSER_HOOK_FORBIDDEN_IMPORTS) {
        expect(provenScopes.has(rule.scope), `no tripwire fixture proves the ban on ${rule.scope}`).toBe(true)
      }
    } finally {
      rmSync(fixtureRoot, { recursive: true, force: true })
    }
  })

  it('is ambient-free outside the browser assembly — the only globalThis access is the default fetch adapter', () => {
    expect(
      ambientViolations(apiUiRuntimeFreeFiles),
      'module-level ambient state and browser globals belong in packages/sdk/src/browser only',
    ).toEqual([])
  })

  it('maskStringLiterals self-test: blanks string data, keeps template ${...} expressions', () => {
    const scan = (source: string): string[] => {
      const fixtureRoot = mkdtempSync(join(tmpdir(), 'mask-string-literals-'))
      try {
        const filePath = join(fixtureRoot, 'fixture.ts')
        writeFileSync(filePath, source)
        return ambientViolations([filePath])
      } finally {
        rmSync(fixtureRoot, { recursive: true, force: true })
      }
    }

    const templateExpression = scan('const url = `${window.location.href}`\n')
    expect(templateExpression).toHaveLength(1)
    expect(templateExpression[0]).toMatch(/-> window\.$/)

    expect(
      scan("const copy = 'injected into every browser batch; it never reaches a document. Rotate it'\n"),
      'a static string literal is data, not a browser-global access',
    ).toEqual([])

    const nested = scan('const label = `${`prose window. ${navigator.userAgent}`}`\n')
    expect(nested, 'the nested static chunk is blanked; its expression stays code').toHaveLength(1)
    expect(nested[0]).toMatch(/-> navigator\.$/)
  })

  it('is a leaf in the workspace graph: the rest of the api SDK, the server, and the db never import it', () => {
    const consumers = [...sourceFiles, ...NON_BROWSER_CONSUMER_ROOTS.flatMap((root) => listSourceFiles(root))]
    expect(
      importViolations(consumers, isBrowserAssemblySpecifier),
      'only the built-in frontends import @kobato/sdk/browser — the server, the db, and the document model never do',
    ).toEqual([])
  })

  it('keeps @orpc/tanstack-query at exactly one runtime import site in workspace source', () => {
    const importSites = WORKSPACE_SRC_ROOTS.flatMap((root) => listSourceFiles(root))
      .filter((filePath) =>
        collectRuntimeImportSpecifiers(readFileSync(filePath, 'utf8')).some((specifier) =>
          isPackageOrSubpath(specifier, '@orpc/tanstack-query'),
        ),
      )
      .map(relativePath)
      .sort()
    expect(importSites, 'the TanStack Query binding of the oRPC client runs in one module').toEqual([
      'packages/sdk/src/browser/orpc-query.ts',
    ])
  })
})

describe('arch: the api contracts layer stays transport-free', () => {
  it('discovers the contracts src tree', () => {
    expect(contractsFiles.length, 'the wire vocabulary lives under packages/api/src/contracts').toBeGreaterThan(20)
  })

  it('imports no @orpc/* package — schema-only consumers never pull the RPC runtime', () => {
    expect(importViolations(contractsFiles, (specifier) => isPackageOrSubpath(specifier, '@orpc'))).toEqual([])
  })

  it('never imports the rpc or client layers of the SDK', () => {
    expect(
      importViolations(
        contractsFiles,
        (specifier) =>
          isPackageOrSubpath(specifier, '@kobato/api/rpc') || isPackageOrSubpath(specifier, '@kobato/api/client'),
      ),
    ).toEqual([])
  })
})
