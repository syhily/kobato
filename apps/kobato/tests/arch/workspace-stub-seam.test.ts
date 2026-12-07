import { expectLivePaths, readRaw, walkFiles } from '@tests/arch/repo-files'
import { importDeclarations } from '@tests/arch/repo-imports'
import { describe, expect, it } from 'vitest'

const SCAN_TREES = ['apps/kobato/tests/unit', 'apps/kobato/tests/snaps'] as const

const CLIENT_SPECIFIER = '@kobato/sdk/browser/client'
const ORPC_QUERY_SPECIFIER = '@kobato/sdk/browser/orpc-query'
const SETTINGS_MUTATION_SPECIFIER = '@/ui/settings/use-settings-mutation'
const QUOTED_ORPC_QUERY_ACCESSOR = /(['"`])orpcQuery\1/
const ORPC_QUERY_PROPERTY_KEY = /\borpcQuery\s*:/
const QUOTED_SETTINGS_MUTATION_ACCESSOR = /(['"`])useSettingsMutation\1/
const SETTINGS_MUTATION_PROPERTY_KEY = /\buseSettingsMutation\s*:/
const TEST_EXTENSIONS: readonly string[] = ['.test.ts', '.test.tsx']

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
  return importDeclarations(source).some((occurrence) => occurrence.specifier === CLIENT_SPECIFIER)
}

function spiedAccessors(source: string): string[] {
  return [
    ...callArguments(source, 'spyOn('),
    ...callArguments(source, 'defineProperty('),
    ...callArguments(source, 'defineProperties('),
  ]
}

function fakesOrpcQuery(source: string): boolean {
  if (
    importDeclarations(source).some(
      (occurrence) => occurrence.kind === 'mock' && occurrence.specifier === ORPC_QUERY_SPECIFIER,
    )
  ) {
    return true
  }
  return spiedAccessors(source).some(
    (argument) => QUOTED_ORPC_QUERY_ACCESSOR.test(argument) || ORPC_QUERY_PROPERTY_KEY.test(argument),
  )
}

function fakesSettingsMutation(source: string): boolean {
  if (
    importDeclarations(source).some(
      (occurrence) => occurrence.kind === 'mock' && occurrence.specifier === SETTINGS_MUTATION_SPECIFIER,
    )
  ) {
    return true
  }
  return spiedAccessors(source).some(
    (argument) => QUOTED_SETTINGS_MUTATION_ACCESSOR.test(argument) || SETTINGS_MUTATION_PROPERTY_KEY.test(argument),
  )
}

describe('workspace stub seam', () => {
  it('unit and snaps suites reach the backend through @tests/utils/stub-kobato, never a faked sdk browser client', () => {
    expectLivePaths([...SCAN_TREES], 'SCAN_TREES')
    const offenders: string[] = []
    for (const tree of SCAN_TREES) {
      for (const file of walkFiles(tree, { extensions: TEST_EXTENSIONS, missing: 'skip' })) {
        const source = readRaw(file)
        if (fakesSdkBrowserClient(source) || fakesOrpcQuery(source) || fakesSettingsMutation(source)) {
          offenders.push(file)
        }
      }
    }
    expect(
      offenders,
      `suites faking the sdk browser client or the settings mutation: ${offenders.join(', ')} — workspace suites reach the backend through @tests/utils/stub-kobato`,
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
      ['orpc-query import-expression mock', "vi.mock(import('@kobato/sdk/browser/orpc-query'), () => ({}))", true],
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
      ['orpc-query unmock', "vi.unmock('@kobato/sdk/browser/orpc-query', factory)", false],
      ['client backtick specifier', 'const mod = await import(`@kobato/sdk/browser/client`)', true],
      [
        'settings-mutation mock',
        "vi.mock('@/ui/settings/use-settings-mutation', () => ({ useSettingsMutation: fake }))",
        true,
      ],
      ['settings-mutation double-quoted mock', 'vi.mock("@/ui/settings/use-settings-mutation", () => ({}))', true],
      ['settings-mutation doMock', "vi.doMock('@/ui/settings/use-settings-mutation', factory)", true],
      [
        'settings-mutation awaited-import mock',
        "vi.mock(await import('@/ui/settings/use-settings-mutation'), () => ({}))",
        true,
      ],
      [
        'settings-mutation import-expression mock',
        "vi.mock(import('@/ui/settings/use-settings-mutation'), () => ({}))",
        true,
      ],
      ['settings-mutation backtick mock', 'vi.mock(`@/ui/settings/use-settings-mutation`, () => ({}))', true],
      ['settings-mutation doUnmock', "vi.doUnmock('@/ui/settings/use-settings-mutation', factory)", false],
      [
        'settings-mutation spy',
        "vi.spyOn(await import('@/ui/settings/use-settings-mutation'), 'useSettingsMutation')",
        true,
      ],
      [
        'settings-mutation two-argument spy',
        "const mod = await import('@/ui/settings/use-settings-mutation')\nvi.spyOn(mod, 'useSettingsMutation')",
        true,
      ],
      [
        'settings-mutation three-argument member-chain spy',
        "vi\n  .spyOn(await import('@/ui/settings/use-settings-mutation'), 'useSettingsMutation', 'get')",
        true,
      ],
      ['settings-mutation defineProperty getter', "Object.defineProperty(mod, 'useSettingsMutation', { get })", true],
      ['orpc-query key-only usage', 'const key = orpcQuery.admin.fonts.list.key()', false],
      ['settings-mutation legit hook call', 'const { commit } = useSettingsMutation()', false],
      [
        'settings-mutation legit import and call',
        "import { useSettingsMutation } from '@/ui/settings/use-settings-mutation'\nconst result = useSettingsMutation()",
        false,
      ],
      ['settings-mutation shorthand object', 'const deps = { useSettingsMutation }', false],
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
        const detected = fakesSdkBrowserClient(source) || fakesOrpcQuery(source) || fakesSettingsMutation(source)
        return detected !== flagged
      })
      .map(([name]) => name)
    expect(mismatches).toEqual([])
  })
})
