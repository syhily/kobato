import { REPO_ROOT } from '@kobato/test/repo-root'
import { stripComments } from '@tests/arch/repo-comments'
import {
  importDeclarations,
  importSpecifiers,
  importsOf,
  isHoistedImport,
  isRuntimeImport,
  specifiersOf,
} from '@tests/arch/repo-imports'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('repo-imports', () => {
  it('keeps an import whose line carries a // or a block comment inside a string', () => {
    expect(importSpecifiers(stripComments("const u = 'a//b'; import 'p'"))).toEqual(['p'])
    expect(importSpecifiers(stripComments("const v = 'x/*y*/z'; import 'q'"))).toEqual(['q'])
  })

  it('marks static, side-effect and re-export forms as hoisted and the rest as body-evaluated', () => {
    const hoisted = (source: string): boolean[] =>
      importDeclarations(source).map((occurrence) => isHoistedImport(occurrence))
    expect(hoisted("import { a } from 'static'\nimport 'side-effect'\nexport * from 'star-export'")).toEqual([
      true,
      true,
      true,
    ])
    expect(hoisted("import type { t } from 'typed'")).toEqual([true])
    expect(
      hoisted("const load = () => import('dynamic')\nvi.mock('mocked', factory)\nvi.doUnmock('unmocked')"),
    ).toEqual([false, false, false])
  })

  it('extracts static, dynamic, vi.mock, and side-effect import specifiers, and none from comments', () => {
    expect(importSpecifiers("import x from 'a'\nimport { b } from 'b'")).toEqual(['a', 'b'])
    expect(importSpecifiers("const m = await import('c')")).toEqual(['c'])
    expect(importSpecifiers("vi.mock('d', () => ({}))")).toEqual(['d'])
    expect(importSpecifiers("import 'e'")).toEqual(['e'])
    const commented = "// import 'x'\n/* import 'y' */\nimport 'z'"
    expect(importSpecifiers(stripComments(commented))).toEqual(['z'])
  })

  it('classifies dynamic imports with options as value occurrences', () => {
    expect(importDeclarations('export const load = (name: string) => import(`./locales/${name}`)')).toEqual([])
    expect(importDeclarations("export const loadTheme = () => import('themes/dark', { async: true })")).toEqual([
      {
        kind: 'dynamic',
        specifier: 'themes/dark',
        value: true,
        typeOnly: false,
        bindings: [],
        clause: null,
        text: "import('themes/dark', { async: true })",
      },
    ])
  })
})

describe('isRuntimeImport', () => {
  it('accepts hoisted value and dynamic value occurrences and rejects type-only, mock, and unmock ones', () => {
    const runtime = (source: string): boolean[] =>
      importDeclarations(source).map((occurrence) => isRuntimeImport(occurrence))
    expect(runtime("import { a } from 'x'\nimport 'y'\nexport * from 'z'\nconst load = () => import('d')")).toEqual([
      true,
      true,
      true,
      true,
    ])
    expect(runtime("import type { t } from 'x'\ntype K = typeof import('q')")).toEqual([false, false])
    expect(runtime("vi.mock('m', () => ({}))\nvi.doUnmock('u')")).toEqual([false, false])
  })
})

describe('importDeclarations', () => {
  const kinds = (source: string): string[] =>
    importDeclarations(source).map(({ specifier, typeOnly }) => `${specifier} ${typeOnly ? 'type' : 'value'}`)

  const forms = (source: string): string[] =>
    importDeclarations(source).map(({ specifier, kind }) => `${specifier} ${kind}`)

  it('classifies static, side-effect, dynamic, and re-export occurrences by kind', () => {
    const source = [
      "import binding, { type A, b as c } from 'mixed'",
      "import * as ns from 'namespace'",
      "import type OnlyType from 'type-default'",
      "import { type JustType } from 'type-braced'",
      "import { type Mixed, value } from 'value-mixed'",
      "import 'side-effect'",
      "export const load = () => import('dynamic')",
      "export { reexported } from 're-export'",
      "export * from 'star-export'",
      "export * as namedStar from 'star-named'",
      "export type { TypeExport } from 'type-re-export'",
      "export type * from 'type-star-export'",
    ].join('\n')
    expect(kinds(source)).toEqual([
      'mixed value',
      'namespace value',
      'type-default type',
      'type-braced type',
      'value-mixed value',
      'side-effect value',
      'dynamic value',
      're-export value',
      'star-export value',
      'star-named value',
      'type-re-export type',
      'type-star-export type',
    ])
  })

  it('reports kind for every import form including the vitest mock and unmock calls', () => {
    const source = [
      "import binding from 'static-default'",
      "import { named } from 'static-named'",
      "import type T from 'static-type-default'",
      "import 'side-effect'",
      "const load = () => import('dynamic')",
      "export { reexported } from 're-export'",
      "export * from 're-export-star'",
      "export * as namedStar from 're-export-star-named'",
      "export type { TypeExport } from 're-export-type'",
      "export type * from 're-export-type-star'",
      "vi.mock('mocked', () => ({}))",
      "vi.doMock('do-mocked', () => ({}))",
      "vi.unmock('unmocked')",
      "vi.doUnmock('do-unmocked')",
    ].join('\n')
    expect(forms(source)).toEqual([
      'static-default static',
      'static-named static',
      'static-type-default static',
      'side-effect side-effect',
      'dynamic dynamic',
      're-export re-export',
      're-export-star re-export',
      're-export-star-named re-export',
      're-export-type re-export',
      're-export-type-star re-export',
      'mocked mock',
      'do-mocked mock',
      'unmocked unmock',
      'do-unmocked unmock',
    ])
  })

  it('extracts clause bindings in clause order', () => {
    const bindingsOf = (source: string): readonly string[] => importDeclarations(source)[0]!.bindings
    expect(bindingsOf("import single from 'x'")).toEqual(['single'])
    expect(bindingsOf("import * as ns from 'x'")).toEqual(['ns'])
    expect(bindingsOf("import { a, b } from 'x'")).toEqual(['a', 'b'])
    expect(bindingsOf("import { a as b } from 'x'")).toEqual(['b'])
    expect(bindingsOf("import { 'string-name' as sn } from 'x'")).toEqual(['sn'])
    expect(bindingsOf("import { type A } from 'x'")).toEqual(['A'])
    expect(bindingsOf("import { type A as B } from 'x'")).toEqual(['B'])
    expect(bindingsOf("import type Default from 'x'")).toEqual(['Default'])
    expect(bindingsOf("import type * as types from 'x'")).toEqual(['types'])
    expect(bindingsOf("import d, { y } from 'x'")).toEqual(['d', 'y'])
    expect(bindingsOf("import d, * as ns from 'x'")).toEqual(['d', 'ns'])
    expect(bindingsOf("import binding, { type A, b as c } from 'x'")).toEqual(['binding', 'A', 'c'])
    expect(bindingsOf("import {} from 'x'")).toEqual([])
    expect(bindingsOf("import { 'a as b' as c } from 'x'")).toEqual(['c'])
    expect(bindingsOf("import { type 'a,b' as T } from 'x'")).toEqual(['T'])
    expect(kinds("import { type 'a,b' as T } from 'x'")).toEqual(['x type'])
    expect(importDeclarations("import {\n  alpha,\n  beta,\n} from 'multi'")[0]!.bindings).toEqual(['alpha', 'beta'])
  })

  it('leaves bindings empty for side-effect, dynamic, re-export, and mock occurrences', () => {
    expect(importDeclarations("import 'side'")[0]!.bindings).toEqual([])
    expect(importDeclarations("const m = () => import('dynamic')")[0]!.bindings).toEqual([])
    expect(importDeclarations("export { x } from 're-export'")[0]!.bindings).toEqual([])
    const starNamed = importDeclarations("export * as ns from 'x'")[0]!
    expect(starNamed.kind).toBe('re-export')
    expect(starNamed.bindings).toEqual([])
    expect(importDeclarations("vi.mock('mocked', () => ({}))")[0]!.bindings).toEqual([])
  })

  it('reads a plain template literal specifier but refuses an interpolated one', () => {
    expect(forms('const loadTheme = () => import(`themes/dark`)')).toEqual(['themes/dark dynamic'])
    expect(forms('import { a } from `from-template`')).toEqual(['from-template static'])
    expect(forms('import `side-template`')).toEqual(['side-template side-effect'])
    expect(forms('vi.mock(`template-mocked`, () => ({}))')).toEqual(['template-mocked mock'])
    expect(importDeclarations('const load = (base: string) => import(`${base}/tail`)')).toEqual([])
    expect(importDeclarations('vi.mock(`part-${suffix}`, factory)')).toEqual([])
  })

  it('reports vitest module mocks across quote styles and import expressions', () => {
    expect(forms("vi.mock('single', () => ({}))")).toEqual(['single mock'])
    expect(forms('vi.mock("double", () => ({}))')).toEqual(['double mock'])
    expect(forms('vi.mock(`backtick`, () => ({}))')).toEqual(['backtick mock'])
    expect(forms("vi.doMock('do-mocked', () => ({}))")).toEqual(['do-mocked mock'])
    expect(forms("vi.unmock('unmocked')")).toEqual(['unmocked unmock'])
    expect(forms("vi.doUnmock('do-unmocked')")).toEqual(['do-unmocked unmock'])
    expect(forms("vi.mock(import('wrapped'), () => ({}))")).toEqual(['wrapped mock', 'wrapped dynamic'])
    expect(forms("vi.mock(await import('awaited'), () => ({}))")).toEqual(['awaited mock', 'awaited dynamic'])
  })

  it('gives mock occurrences value facts and a text spanning through the first argument', () => {
    const direct = importDeclarations("vi.mock('direct', factory)")[0]!
    expect(direct.kind).toBe('mock')
    expect(direct.specifier).toBe('direct')
    expect(direct.value).toBe(true)
    expect(direct.typeOnly).toBe(false)
    expect(direct.bindings).toEqual([])
    expect(direct.clause).toBeNull()
    expect(direct.text).toBe("vi.mock('direct'")
    const expression = importDeclarations("vi.doMock(await import('lazy'), factory)")[0]!
    expect(expression.kind).toBe('mock')
    expect(expression.specifier).toBe('lazy')
    expect(expression.text).toBe("vi.doMock(await import('lazy')")
    const template = importDeclarations('vi.unmock(`template`)')[0]!
    expect(template.text).toBe('vi.unmock(`template`')
  })

  it('requires the mock literal to fill the whole first argument', () => {
    expect(importDeclarations('vi.mock(path, factory)')).toEqual([])
    expect(importDeclarations("vi.mock('a' + b, factory)")).toEqual([])
    expect(importDeclarations("vi.mock('a' as string, factory)")).toEqual([])
    expect(importDeclarations("vi.mock('a' satisfies string, factory)")).toEqual([])
    expect(forms("vi.doMock(import('a', { with: { type: 'json' } }), factory)")).toEqual(['a dynamic'])
  })

  it('accepts whitespace and newlines between vi and the mock method', () => {
    expect(forms(['vi', "  .mock('spread', factory)"].join('\n'))).toEqual(['spread mock'])
    expect(forms('vi .unmock("spaced")')).toEqual(['spaced unmock'])
  })

  it('reports a multi-line mock call', () => {
    const multiline = ['vi.mock(', "  'multi-line',", '  factory,', ')'].join('\n')
    const occurrence = importDeclarations(multiline)[0]!
    expect(occurrence.kind).toBe('mock')
    expect(occurrence.specifier).toBe('multi-line')
    expect(occurrence.text).toBe("vi.mock(\n  'multi-line'")
  })

  it('never reports a mock inside a regex literal', () => {
    expect(importDeclarations("const d = /vi\\.mock\\('x'\\)/")).toEqual([])
  })

  it('keeps dynamic import text whole across option objects, empty strings, and nested braces', () => {
    const emptyString = importDeclarations("import('x', { a: '' })")[0]!
    expect(emptyString.kind).toBe('dynamic')
    expect(emptyString.text).toBe("import('x', { a: '' })")
    const attributes = importDeclarations("import('x', { with: { type: 'json' } })")[0]!
    expect(attributes.kind).toBe('dynamic')
    expect(attributes.text).toBe("import('x', { with: { type: 'json' } })")
  })

  it('never reports a mock for other vi calls, string data, or comments', () => {
    expect(importDeclarations("const m = await vi.importActual('actual')")).toEqual([])
    expect(importDeclarations('const spy = vi.mocked(fn)')).toEqual([])
    expect(importDeclarations("vi.mock(join('a', 'b'), factory)")).toEqual([])
    expect(importDeclarations('const source = "vi.mock(\'stringed\', () => ({}))"')).toEqual([])
    expect(importDeclarations("const templated = `vi.mock('templated', () => ({}))`")).toEqual([])
    expect(importDeclarations("// vi.mock('commented', () => ({}))")).toEqual([])
    expect(importDeclarations("/* vi.doMock('blocked', () => ({})) */\nimport 'kept'")).toEqual([
      expect.objectContaining({ specifier: 'kept', kind: 'side-effect' }),
    ])
  })

  it('keeps the clause and declaration text so pins can render import sites', () => {
    const declaration = importDeclarations("import { hasAdmin } from 'db'")[0]!
    expect(declaration.clause).toBe('{ hasAdmin } ')
    expect(declaration.text).toBe("import { hasAdmin } from 'db'")
    const multiline = importDeclarations("import {\n  alpha,\n  beta,\n} from 'db'")[0]!
    expect(multiline.clause).toBe('{\n  alpha,\n  beta,\n} ')
    const sideEffect = importDeclarations("import 'db'")[0]!
    expect(sideEffect.clause).toBeNull()
    expect(sideEffect.text).toBe("import 'db'")
    const dynamic = importDeclarations("const m = () => import('db')")[0]!
    expect(dynamic.clause).toBeNull()
    expect(dynamic.text).toBe("import('db')")
  })

  it('reports a specifier imported both ways with one occurrence per kind', () => {
    const source = "import type { Shape } from 'both'\nimport { make } from 'both'"
    expect(kinds(source)).toEqual(['both type', 'both value'])
  })

  it('parses multi-line import lists and comments inside the clause after stripComments', () => {
    expect(kinds("import {\n  alpha,\n  beta,\n} from 'multi'")).toEqual(['multi value'])
    expect(kinds(stripComments("import { alpha /*, beta */ } from 'commented'"))).toEqual(['commented value'])
    expect(kinds(stripComments("// import 'gone'\nimport 'kept'"))).toEqual(['kept value'])
    expect(kinds(stripComments("/* import 'blocked' */\nconst a = 1; import 'after-statement'"))).toEqual([
      'after-statement value',
    ])
  })

  it('never reports import-like text inside strings, template literals, or regex literals', () => {
    expect(importDeclarations('const a = "import(\'stringed\')"')).toEqual([])
    expect(importDeclarations('const b = \'import { q } from "quoted"\'')).toEqual([])
    expect(importDeclarations("const c = `from 'templated' import 'also-templated'`")).toEqual([])
    expect(importDeclarations("const d = /import\\s+'regexed'/")).toEqual([])
    expect(importDeclarations('const e = import.meta.env.SSR')).toEqual([])
    expect(kinds("const u = 'a//b'; import 'after-string'")).toEqual(['after-string value'])
    expect(kinds("const v = 'x/*y*/z'; import 'after-masked'")).toEqual(['after-masked value'])
  })

  it('classifies a typeof import query as type-only and a bare type-position import() as a value import', () => {
    expect(kinds("type K = typeof import('queried')")).toEqual(['queried type'])
    expect(kinds("function f(): import('annotated').Thing")).toEqual(['annotated value'])
  })

  it('handles aliases, default and namespace combinations, and import attributes', () => {
    expect(kinds("import { a as b } from 'aliased'")).toEqual(['aliased value'])
    expect(kinds("import d, * as ns from 'both-bindings'")).toEqual(['both-bindings value'])
    expect(kinds("import x, { y } from 'default-named'")).toEqual(['default-named value'])
    expect(kinds("import { 'string-name' as sn } from 'string-named'")).toEqual(['string-named value'])
    expect(kinds("import { attr } from 'attributed' with { type: 'json' }")).toEqual(['attributed value'])
    expect(kinds("import type * as types from 'type-namespace'")).toEqual(['type-namespace type'])
    expect(kinds("import {} from 'empty-braces'")).toEqual(['empty-braces value'])
  })

  it('treats a binding named type as a value import', () => {
    expect(kinds("import { type as X } from 'named-type'")).toEqual(['named-type value'])
    expect(kinds("import { type } from 'bare'")).toEqual(['bare value'])
    expect(kinds("import { type A as B } from 'type-alias'")).toEqual(['type-alias type'])
  })

  it('classifies sources that still carry comments by stripping them before the scan', () => {
    expect(kinds("import /* from 'z' */ { a } from 'x'")).toEqual(['x value'])
    expect(kinds("import 'before'\n// import 'y'\nimport 'after'")).toEqual(['before value', 'after value'])
    expect(kinds("/* import 'blocked' */\nimport 'kept'")).toEqual(['kept value'])
  })
})

describe('importsOf', () => {
  it('memoises the classification per file and re-lexes when the file changes on disk', () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'repo-imports-'))
    try {
      const full = join(tempRoot, 'fixture.ts')
      const rel = relative(REPO_ROOT, full).replaceAll(sep, '/')
      writeFileSync(full, "import 'first'\n")
      const first = importsOf(rel)
      expect(specifiersOf(rel)).toEqual(['first'])
      expect(importsOf(rel)).toBe(first)
      expect(first).toEqual([
        {
          kind: 'side-effect',
          specifier: 'first',
          value: true,
          typeOnly: false,
          bindings: [],
          clause: null,
          text: "import 'first'",
        },
      ])
      writeFileSync(full, "import 'second'\n// the rewrite carries a different size so the stamp cannot survive\n\n")
      expect(specifiersOf(rel)).toEqual(['second'])
      expect(importsOf(rel)).not.toBe(first)
      expect(importsOf(rel)).toEqual([
        {
          kind: 'side-effect',
          specifier: 'second',
          value: true,
          typeOnly: false,
          bindings: [],
          clause: null,
          text: "import 'second'",
        },
      ])
    } finally {
      rmSync(tempRoot, { recursive: true, force: true })
    }
  })
})
