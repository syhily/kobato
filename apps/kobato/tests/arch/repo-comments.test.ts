import { type CommentSyntax, commentSpans, stripComments } from '@tests/arch/repo-comments'
import { describe, expect, it } from 'vitest'

describe('repo-comments', () => {
  it('strips block and line comments but keeps a // inside a string', () => {
    expect(stripComments('const a = /* hidden */ 1;')).toBe('const a =  1;')
    expect(stripComments('const a = 1 // trailing')).toBe('const a = 1 ')
    expect(stripComments("const url = 'http://example.com'")).toBe("const url = 'http://example.com'")
  })

  it('removes a comment inside a template interpolation', () => {
    expect(stripComments('const s = `a ${x /* inner */} b`;')).toBe('const s = `a ${x } b`;')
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
    expect(spansOf("const x = (a + b) / 2 // import 'p'", 'js')).toEqual([{ line: 1, text: " import 'p'" }])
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
