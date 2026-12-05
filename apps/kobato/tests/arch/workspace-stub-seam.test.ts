import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = process.cwd()

const SCAN_TREES = ['apps/kobato/tests/unit', 'apps/kobato/tests/snaps'] as const

const CLIENT_SPECIFIER = /(['"`])@kobato\/sdk\/browser\/client\1/
const ORPC_QUERY_MOCK = /vi\.(?:do[mM]|m)ock\(\s*(?:await\s+import\(\s*)?(['"`])@kobato\/sdk\/browser\/orpc-query\1/
const QUOTED_ORPC_QUERY_ACCESSOR = /(['"`])orpcQuery\1/
const ORPC_QUERY_PROPERTY_KEY = /\borpcQuery\s*:/

function walk(dir: string): string[] {
  const files: string[] = []
  if (!statSync(dir, { throwIfNoEntry: false })) {
    return files
  }
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry)
    if (statSync(fullPath).isDirectory()) {
      files.push(...walk(fullPath))
    } else if (entry.endsWith('.test.ts') || entry.endsWith('.test.tsx')) {
      files.push(fullPath)
    }
  }
  return files
}

function repoRelative(file: string): string {
  return relative(REPO_ROOT, file).replace(/\\/g, '/')
}

function callArguments(source: string, callee: string): string[] {
  const args: string[] = []
  let from = source.indexOf(callee)
  while (from !== -1) {
    const open = source.indexOf('(', from)
    if (open !== -1) {
      let depth = 1
      let cursor = open + 1
      while (cursor < source.length && depth > 0) {
        if (source[cursor] === '(') {
          depth += 1
        } else if (source[cursor] === ')') {
          depth -= 1
        }
        cursor += 1
      }
      args.push(source.slice(open + 1, cursor - 1))
    }
    from = source.indexOf(callee, from + callee.length)
  }
  return args
}

function fakesSdkBrowserClient(source: string): boolean {
  return CLIENT_SPECIFIER.test(source)
}

function fakesOrpcQuery(source: string): boolean {
  if (ORPC_QUERY_MOCK.test(source)) {
    return true
  }
  const spied = [
    ...callArguments(source, 'spyOn('),
    ...callArguments(source, 'defineProperty('),
    ...callArguments(source, 'defineProperties('),
  ]
  return spied.some((argument) => QUOTED_ORPC_QUERY_ACCESSOR.test(argument) || ORPC_QUERY_PROPERTY_KEY.test(argument))
}

describe('workspace stub seam', () => {
  it('unit and snaps suites reach the backend through @tests/utils/stub-kobato, never a faked sdk browser client', () => {
    const offenders: string[] = []
    for (const tree of SCAN_TREES) {
      for (const filePath of walk(join(REPO_ROOT, tree))) {
        const source = readFileSync(filePath, 'utf8')
        if (fakesSdkBrowserClient(source) || fakesOrpcQuery(source)) {
          offenders.push(repoRelative(filePath))
        }
      }
    }
    expect(
      offenders,
      `suites faking the sdk browser client: ${offenders.join(', ')} — workspace suites reach the backend through @tests/utils/stub-kobato`,
    ).toEqual([])
  })

  it('detector self-test: flags every faked-client shape, accepts the legit seam usage', () => {
    const cases: Array<[string, string, boolean]> = [
      ['client static import', "import { orpc } from '@kobato/sdk/browser/client'", true],
      ['client dynamic import', "const mod = await import('@kobato/sdk/browser/client')", true],
      ['client double-quoted mock', 'vi.mock("@kobato/sdk/browser/client", () => ({ orpc: {} }))', true],
      ['client doMock', "vi.doMock('@kobato/sdk/browser/client', () => ({}))", true],
      ['client getter spy', "vi.spyOn(await import('@kobato/sdk/browser/client'), 'orpc')", true],
      [
        'client two-argument getter spy',
        "const mod = await import('@kobato/sdk/browser/client')\nvi.spyOn(mod, 'orpc')",
        true,
      ],
      ['orpc-query mock', "vi.mock('@kobato/sdk/browser/orpc-query', () => ({ orpcQuery: {} }))", true],
      ['orpc-query doMock', "vi.doMock('@kobato/sdk/browser/orpc-query', factory)", true],
      [
        'orpc-query three-argument spy',
        "vi.spyOn(await import('@kobato/sdk/browser/orpc-query'), 'orpcQuery', 'get')",
        true,
      ],
      [
        'orpc-query member-chain spy',
        "vi\n  .spyOn(await import('@kobato/sdk/browser/orpc-query'), 'orpcQuery', 'get')",
        true,
      ],
      ['orpc-query parenthesised double-quoted spy', 'vi.spyOn((mod), "orpcQuery", "get")', true],
      ['orpc-query defineProperty getter', "Object.defineProperty(mod, 'orpcQuery', { get })", true],
      [
        'orpc-query defineProperties getter table',
        'Object.defineProperties(mod, { orpcQuery: { get: () => fake } })',
        true,
      ],
      ['orpc-query backtick specifier', 'vi.mock(`@kobato/sdk/browser/orpc-query`, () => ({ orpcQuery: {} }))', true],
      ['client backtick specifier', 'const mod = await import(`@kobato/sdk/browser/client`)', true],
      ['orpc-query key-only usage', 'const key = orpcQuery.admin.fonts.list.key()', false],
      ['globalThis fetch spy', "vi.spyOn(globalThis, 'fetch')", false],
      [
        'fetch spy beside a legit orpc-query import',
        "vi.spyOn(globalThis, 'fetch')\nconst keys = orpcQuery.admin.fonts.list.key()\nimport q from '@kobato/sdk/browser/orpc-query'",
        false,
      ],
      [
        'fetch spy with a nested-paren call before a legit key()',
        "vi.spyOn(globalThis, 'fetch').mockImplementation((input) => transform(input, { deep: (x) => x }))\nconst k = orpcQuery.public.github.avatar.key()",
        false,
      ],
    ]
    const mismatches = cases
      .filter(([, source, flagged]) => {
        const detected = fakesSdkBrowserClient(source) || fakesOrpcQuery(source)
        return detected !== flagged
      })
      .map(([name]) => name)
    expect(mismatches).toEqual([])
  })
})
