import type { CommentSyntax } from '@tests/arch/repo-scan'

import { REPO_ROOT } from '@kobato/test/repo-root'
import {
  commentSpans,
  countOccurrences,
  diffAuditedEdges,
  expectLivePaths,
  importDeclarations,
  importSpecifiers,
  listDirectories,
  pathExists,
  readRaw,
  readSource,
  stripComments,
  walkFiles,
} from '@tests/arch/repo-scan'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, sep } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let tempRoot: string

const repoRelative = (full: string): string => relative(REPO_ROOT, full).replaceAll(sep, '/')

beforeAll(() => {
  tempRoot = mkdtempSync(join(tmpdir(), 'repo-scan-'))
  const write = (rel: string, content: string): void => {
    const full = join(tempRoot, rel)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, content)
  }
  write('a.ts', 'const a = 1 // note\n')
  write('b.tsx', 'export const b = 2\n')
  write('c.mts', 'export const c = 3\n')
  write('d.css', '.a { color: red }\n')
  write('e.json', '{}\n')
  write('sub/f.ts', 'export const f = 4\n')
  write('sub/deeper/g.txt', 'g\n')
  write('skip/g.ts', 'export const g = 5\n')
  mkdirSync(join(tempRoot, 'empty'))
})

afterAll(() => {
  rmSync(tempRoot, { recursive: true, force: true })
})

describe('repo-scan', () => {
  it('strips block and line comments but keeps a // inside a string', () => {
    expect(stripComments('const a = /* hidden */ 1;')).toBe('const a =  1;')
    expect(stripComments('const a = 1 // trailing')).toBe('const a = 1 ')
    expect(stripComments("const url = 'http://example.com'")).toBe("const url = 'http://example.com'")
  })

  it('removes a comment inside a template interpolation', () => {
    expect(stripComments('const s = `a ${x /* inner */} b`;')).toBe('const s = `a ${x } b`;')
  })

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

  it('walks the default extensions over an absolute root, sorted and repository-relative', () => {
    const expected = ['a.ts', 'b.tsx', 'c.mts', 'skip/g.ts', 'sub/f.ts'].map((rel) => repoRelative(join(tempRoot, rel)))
    expect(walkFiles(tempRoot)).toEqual(expected)
  })

  it('walks every file when extensions is null', () => {
    const expected = ['a.ts', 'b.tsx', 'c.mts', 'd.css', 'e.json', 'skip/g.ts', 'sub/deeper/g.txt', 'sub/f.ts'].map(
      (rel) => repoRelative(join(tempRoot, rel)),
    )
    expect(walkFiles(tempRoot, { extensions: null })).toEqual(expected)
  })

  it('skips an ignored directory name', () => {
    const expected = ['a.ts', 'b.tsx', 'c.mts', 'sub/f.ts'].map((rel) => repoRelative(join(tempRoot, rel)))
    expect(walkFiles(tempRoot, { ignore: new Set(['skip']) })).toEqual(expected)
  })

  it('applies the filter to every yielded path', () => {
    const expected = ['b.tsx', 'c.mts', 'd.css', 'e.json', 'sub/deeper/g.txt'].map((rel) =>
      repoRelative(join(tempRoot, rel)),
    )
    expect(walkFiles(tempRoot, { extensions: null, filter: (file) => !file.endsWith('.ts') })).toEqual(expected)
  })

  it('supports a .d.ts exclusion filter for source walks', () => {
    const sourceRoot = mkdtempSync(join(tmpdir(), 'repo-scan-filter-'))
    try {
      mkdirSync(join(sourceRoot, 'src'), { recursive: true })
      writeFileSync(join(sourceRoot, 'src', 'real.ts'), 'export const real = 1\n')
      writeFileSync(join(sourceRoot, 'src', 'types.d.ts'), 'export type Declared = 1\n')
      expect(walkFiles(sourceRoot, { extensions: ['.ts', '.tsx'], filter: (file) => !file.endsWith('.d.ts') })).toEqual(
        [repoRelative(join(sourceRoot, 'src', 'real.ts'))],
      )
    } finally {
      rmSync(sourceRoot, { recursive: true, force: true })
    }
  })

  it('lists every directory under the root, sorted and repository-relative, empty ones included', () => {
    const expected = ['empty', 'skip', 'sub', 'sub/deeper'].map((rel) => repoRelative(join(tempRoot, rel)))
    expect(listDirectories(tempRoot)).toEqual(expected)
  })

  it('skips an ignored directory and its subtree', () => {
    const expected = ['empty', 'sub', 'sub/deeper'].map((rel) => repoRelative(join(tempRoot, rel)))
    expect(listDirectories(tempRoot, { ignore: new Set(['skip']) })).toEqual(expected)
  })

  it('throws for a missing listDirectories root and yields an empty list with the skip option', () => {
    const missing = join(tempRoot, 'gone')
    expect(() => listDirectories(missing)).toThrow(missing)
    expect(() => listDirectories(missing)).toThrow(/expected an existing root/)
    expect(listDirectories(missing, { missing: 'skip' })).toEqual([])
  })

  it('throws for a file listDirectories root and names it', () => {
    const file = join(tempRoot, 'a.ts')
    expect(() => listDirectories(file)).toThrow(file)
    expect(() => listDirectories(file)).toThrow(/expected a directory root/)
  })

  it('throws for a missing root and names it in the error', () => {
    const missing = join(tempRoot, 'gone')
    expect(() => walkFiles(missing)).toThrow(missing)
    expect(() => walkFiles(missing)).toThrow(/expected an existing root/)
  })

  it('yields an empty list for a missing root with the skip option', () => {
    expect(walkFiles(join(tempRoot, 'gone'), { missing: 'skip' })).toEqual([])
  })

  it('throws when a nested directory cannot be read', () => {
    if (process.platform === 'win32' || process.getuid?.() === 0) {
      return
    }
    const locked = join(tempRoot, 'locked')
    mkdirSync(locked)
    chmodSync(locked, 0o000)
    try {
      expect(() => walkFiles(tempRoot)).toThrow()
    } finally {
      chmodSync(locked, 0o755)
    }
  })

  it('treats a file root as a one-file walk through the extension filter', () => {
    const tsFile = join(tempRoot, 'a.ts')
    const cssFile = join(tempRoot, 'd.css')
    expect(walkFiles(tsFile)).toEqual([repoRelative(tsFile)])
    expect(walkFiles(cssFile)).toEqual([])
    expect(walkFiles(cssFile, { extensions: null })).toEqual([repoRelative(cssFile)])
  })

  it('resolves a repository-relative root against REPO_ROOT', () => {
    const scanned = walkFiles('apps/kobato/tests/arch', { extensions: ['.test.ts'] })
    expect(scanned).toContain('apps/kobato/tests/arch/repo-scan.test.ts')
    expect(scanned).not.toContain('apps/kobato/tests/arch/repo-scan.ts')
  })

  it('reads raw and stripped sources', () => {
    const rel = repoRelative(join(tempRoot, 'a.ts'))
    expect(readRaw(rel)).toBe('const a = 1 // note\n')
    expect(readSource(rel)).toBe('const a = 1 \n')
  })

  it('reuses a stripped source until the file changes on disk', () => {
    const rel = repoRelative(join(tempRoot, 'cached.ts'))
    writeFileSync(join(tempRoot, 'cached.ts'), 'const a = 1 // note\n')
    expect(readSource(rel)).toBe('const a = 1 \n')
    writeFileSync(join(tempRoot, 'cached.ts'), 'const b = 2 // other note\n\n\n')
    expect(readSource(rel)).toBe('const b = 2 \n\n\n')
    expect(readSource(rel)).toBe(readSource(rel))
  })

  it('counts non-overlapping substring occurrences', () => {
    expect(countOccurrences('a/b/a/b', 'a/b')).toBe(2)
    expect(countOccurrences('aaa', 'aa')).toBe(1)
    expect(countOccurrences('abc', 'x')).toBe(0)
  })

  it('reports whether a repository path exists', () => {
    expect(pathExists('package.json')).toBe(true)
    expect(pathExists('apps/kobato/tests/arch/repo-scan.ts')).toBe(true)
    expect(pathExists('gone/never-existed.ts')).toBe(false)
  })

  it('reports whether a repository directory exists', () => {
    expect(pathExists('apps/kobato/tests/arch')).toBe(true)
    expect(pathExists('apps/kobato/tests/arch/repo-scan.ts/inner')).toBe(false)
  })

  it('asserts every listed repository path is live and names the missing ones', () => {
    expect(() => expectLivePaths(['package.json', 'AGENTS.md'], 'the pinned paths')).not.toThrow()
    expect(() => expectLivePaths(['package.json', 'gone/row.ts'], 'the pinned paths')).toThrow(
      /drop the stale row.*gone\/row\.ts/s,
    )
    const twoMissing = () => expectLivePaths(['package.json', 'gone/row-a.ts', 'gone/row-b.ts'], 'the pinned paths')
    expect(twoMissing).toThrow(/gone\/row-a\.ts/)
    expect(twoMissing).toThrow(/gone\/row-b\.ts/)
    expect(() => expectLivePaths([], 'the pinned paths')).not.toThrow()
  })

  it('resolves a repository-relative listDirectories root against REPO_ROOT', () => {
    const scanned = listDirectories('apps/kobato/tests')
    expect(scanned).toContain('apps/kobato/tests/arch')
    expect(scanned).toContain('apps/kobato/tests/utils')
    expect(scanned).not.toContain('apps/kobato/tests')
  })

  it('diffs audited edges in both directions', () => {
    const edgeKey = (from: string, to: string): string => `${from}->${to}`
    expect(
      diffAuditedEdges(new Map<string, readonly string[]>([['a->b', ['x.ts: import']]]), { a: [] }, edgeKey),
    ).toEqual({
      unexpected: [{ key: 'a->b', sites: ['x.ts: import'] }],
      stale: [],
    })
    expect(diffAuditedEdges(new Map<string, readonly string[]>(), { a: ['b'] }, edgeKey)).toEqual({
      unexpected: [],
      stale: [{ from: 'a', to: 'b' }],
    })
    expect(
      diffAuditedEdges(new Map<string, readonly string[]>([['a->b', ['x.ts: import']]]), { a: ['b'] }, edgeKey),
    ).toEqual({
      unexpected: [],
      stale: [],
    })
  })

  it('looks allowlist rows up through the pin’s own key format', () => {
    const edgeKey = (from: string, to: string): string => `${from} -> ${to}`
    expect(
      diffAuditedEdges(new Map<string, readonly string[]>([['a -> b', ['x.ts: import']]]), { a: ['b'] }, edgeKey),
    ).toEqual({
      unexpected: [],
      stale: [],
    })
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

describe('commentSpans', () => {
  const spansOf = (source: string, syntax: CommentSyntax): { line: number; text: string }[] =>
    commentSpans(source, syntax).map(({ line, text }) => ({ line, text }))

  it('finds js line, trailing, and multi-line block comments', () => {
    expect(spansOf('// leading note\nconst a = 1', 'js')).toEqual([{ line: 1, text: ' leading note' }])
    expect(spansOf('const a = 1 // trailing', 'js')).toEqual([{ line: 1, text: ' trailing' }])
    expect(spansOf('const a = /* one\ntwo */ 1', 'js')).toEqual([{ line: 1, text: ' one\ntwo ' }])
  })

  it('finds a comment inside a template interpolation and a jsx expression comment', () => {
    expect(spansOf('const s = `a ${x /* inner */} b`', 'js')).toEqual([{ line: 1, text: ' inner ' }])
    expect(spansOf('const el = <div>{/* hidden */}</div>', 'js')).toEqual([{ line: 1, text: ' hidden ' }])
  })

  it('ignores comment-like text inside strings, regexes, division, and jsx text', () => {
    expect(spansOf("const url = 'http://example.com'", 'js')).toEqual([])
    expect(spansOf('const name = "a//b"', 'js')).toEqual([])
    expect(spansOf("const s = 'x/*y*/z'", 'js')).toEqual([])
    expect(spansOf('/^https?:\\/\\//.test(u)', 'js')).toEqual([])
    expect(spansOf('const q = b / c', 'js')).toEqual([])
    expect(spansOf('const el = <a>https://example.com</a>', 'js')).toEqual([])
  })

  it('resumes scanning after an apostrophe in jsx text', () => {
    expect(spansOf("<p>It's fine</p>\n// real", 'js')).toEqual([{ line: 2, text: ' real' }])
  })

  it('treats division after ) and jsx closing tags as operators, not regexes', () => {
    expect(spansOf('const x = (a + b) / 2 // real', 'js')).toEqual([{ line: 1, text: ' real' }])
    expect(spansOf('const el = <a>x</a> // real', 'js')).toEqual([{ line: 1, text: ' real' }])
    expect(spansOf('const r = (a + b) / 2\n// next', 'js')).toEqual([{ line: 2, text: ' next' }])
    expect(importSpecifiers(stripComments("const x = (a + b) / 2 // import 'p'"))).toEqual([])
  })

  it('resumes as an operator when a regex never closes', () => {
    expect(spansOf('x = / y\n// real', 'js')).toEqual([{ line: 2, text: ' real' }])
  })

  it('only exempts // after a url scheme following a colon', () => {
    expect(spansOf('case 1: //note', 'js')).toEqual([{ line: 1, text: 'note' }])
    expect(spansOf('ok ? a : //note', 'js')).toEqual([{ line: 1, text: 'note' }])
    expect(spansOf('https: //note', 'js')).toEqual([{ line: 1, text: 'note' }])
    expect(spansOf('const el = <a>https://example.com</a>', 'js')).toEqual([])
    expect(spansOf('const el = <a>ftp://host/x</a>', 'js')).toEqual([])
  })

  it('reports tool directives as spans with their text', () => {
    expect(spansOf('/// <reference types="node" />', 'js')).toEqual([{ line: 1, text: '/ <reference types="node" />' }])
    expect(spansOf('import(/* @vite-ignore */ url)', 'js')).toEqual([{ line: 1, text: ' @vite-ignore ' }])
    expect(spansOf('/**\n * @deprecated use the new one\n */\nexport const old = 1', 'js')).toEqual([
      { line: 1, text: '*\n * @deprecated use the new one\n ' },
    ])
  })

  it('finds css block comments and ignores strings and protocol-relative urls', () => {
    expect(spansOf('.a { /* block */ color: red }', 'css')).toEqual([{ line: 1, text: ' block ' }])
    expect(spansOf("@source '../**/*.{ts,tsx}';", 'css')).toEqual([])
    expect(spansOf('.a { background: url(//cdn.example.com/a.css) }', 'css')).toEqual([])
  })

  it('finds rust line, doc, inner, and nested block comments', () => {
    expect(spansOf('// line', 'rust')).toEqual([{ line: 1, text: ' line' }])
    expect(spansOf('/// doc', 'rust')).toEqual([{ line: 1, text: '/ doc' }])
    expect(spansOf('//! inner', 'rust')).toEqual([{ line: 1, text: '! inner' }])
    expect(spansOf('/* block */', 'rust')).toEqual([{ line: 1, text: ' block ' }])
    expect(spansOf('/* a /* b */ c */', 'rust')).toEqual([{ line: 1, text: ' a /* b */ c ' }])
  })

  it('ignores rust strings, raw strings, and byte strings, and resumes at a real comment', () => {
    expect(spansOf('const s = "a // b";', 'rust')).toEqual([])
    expect(spansOf('const s = r#"a // "b" c"#;', 'rust')).toEqual([])
    expect(spansOf('const s = b"/* x */";', 'rust')).toEqual([])
    expect(spansOf("const c = '/'; fn f<'a>(x: &'a str) // real", 'rust')).toEqual([{ line: 1, text: ' real' }])
  })

  it('finds shell comments at line start, after whitespace, and after a command separator', () => {
    expect(spansOf('# note\ntrue', 'shell')).toEqual([{ line: 1, text: ' note' }])
    expect(spansOf('echo a # note', 'shell')).toEqual([{ line: 1, text: ' note' }])
    expect(spansOf('cmd;# note', 'shell')).toEqual([{ line: 1, text: ' note' }])
    expect(spansOf('( cd x )# real', 'shell')).toEqual([{ line: 1, text: ' real' }])
  })

  it('ignores a shell shebang, quoted hashes, and hash expansions', () => {
    expect(spansOf('#!/bin/sh\necho hi', 'shell')).toEqual([])
    expect(spansOf('echo "# not a comment"', 'shell')).toEqual([])
    expect(spansOf('echo "$# items"', 'shell')).toEqual([])
    expect(spansOf('echo "${#arr[@]}"', 'shell')).toEqual([])
    expect(spansOf('n=${#arr[@]}', 'shell')).toEqual([])
  })

  it('skips shell heredoc bodies until the delimiter line', () => {
    expect(spansOf('cat <<EOF\n# not a comment\nEOF\n# real', 'shell')).toEqual([{ line: 4, text: ' real' }])
    expect(spansOf('cat <<"EOF2"\n# body\nEOF2\ntrue', 'shell')).toEqual([])
    expect(spansOf('cat <<-EOF\n\t# body\nEOF\n# real', 'shell')).toEqual([{ line: 4, text: ' real' }])
    expect(spansOf('cat << EOF\n# body\nEOF\n# real', 'shell')).toEqual([{ line: 4, text: ' real' }])
    expect(spansOf('cat <<A <<B\n# body of A\nA\n# body of B\nB', 'shell')).toEqual([])
  })

  it('carries shell quote state across lines', () => {
    expect(spansOf('echo "a\n# b\nc"\n# real', 'shell')).toEqual([{ line: 4, text: ' real' }])
  })

  it('finds toml comments outside every string form', () => {
    expect(spansOf("path = 'C:\\temp\\' # real", 'toml')).toEqual([{ line: 1, text: ' real' }])
    expect(spansOf('key = "a # b" # real', 'toml')).toEqual([{ line: 1, text: ' real' }])
    expect(spansOf("a = '''x\\\ny'''\n# real", 'toml')).toEqual([{ line: 3, text: ' real' }])
    expect(spansOf('b = """\n# inner\n"""\n# real', 'toml')).toEqual([{ line: 4, text: ' real' }])
    expect(spansOf('key = 1# real', 'toml')).toEqual([{ line: 1, text: ' real' }])
  })

  it('finds only full-line systemd comments', () => {
    expect(spansOf('# note\nExecStart=/bin/kobato\n  ; note', 'systemd')).toEqual([
      { line: 1, text: ' note' },
      { line: 3, text: ' note' },
    ])
    expect(spansOf('ExecStart=/bin/kobato # not a comment', 'systemd')).toEqual([])
  })
})
