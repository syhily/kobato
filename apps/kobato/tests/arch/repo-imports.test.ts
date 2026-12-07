import { stripComments } from '@tests/arch/repo-comments'
import { importDeclarations, importSpecifiers } from '@tests/arch/repo-imports'
import { describe, expect, it } from 'vitest'

describe('repo-imports', () => {
  it('keeps an import whose line carries a // or a block comment inside a string', () => {
    expect(importSpecifiers(stripComments("const u = 'a//b'; import 'p'"))).toEqual(['p'])
    expect(importSpecifiers(stripComments("const v = 'x/*y*/z'; import 'q'"))).toEqual(['q'])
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
        specifier: 'themes/dark',
        value: true,
        typeOnly: false,
        clause: null,
        text: "import('themes/dark', { async: true })",
      },
    ])
  })
})

describe('importDeclarations', () => {
  const kinds = (source: string): string[] =>
    importDeclarations(source).map(({ specifier, typeOnly }) => `${specifier} ${typeOnly ? 'type' : 'value'}`)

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
