import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { prerenderLexicalEditorState, type LexicalPrerenderPorts } from '@kobato/server/infra/lexical/lexical-prerender'
import { assertRecord } from '@kobato/server/tests/utils/assert'
import { lexicalBodyWith, lexicalParagraph } from '@kobato/server/tests/utils/lexical'
import { describe, expect, it } from 'vitest'

const ports: LexicalPrerenderPorts = {
  renderMath: (tex, opts) => `<math data-display="${opts.displayMode ? 'block' : 'inline'}">server:${tex}</math>`,
  loadHighlighter: async () =>
    testFixture<Awaited<ReturnType<NonNullable<LexicalPrerenderPorts['loadHighlighter']>>>>({
      codeToHtml: (code: string, options?: { lang?: string }) =>
        `<pre data-lang="${options?.lang}">server:${code}</pre>`,
    }),
  supportedLanguages: new Set(['typescript', 'text']),
}

function parse(state: unknown) {
  return lexicalEditorStateSchema.parse(state)
}

function at(state: ReturnType<typeof parse>, ...path: number[]): Record<string, unknown> {
  let node: Record<string, unknown> = assertRecord(state.root)
  for (const index of path) {
    node = testFixture<Record<string, unknown>[]>(node.children)[index]!
  }
  return node
}

describe('infra/lexical/lexical-prerender — prerenderLexicalEditorState', () => {
  it('returns the state untouched when no artifact slot is pending', async () => {
    const state = parse(lexicalBodyWith([lexicalParagraph('plain')]))
    expect(await prerenderLexicalEditorState(state, ports)).toBe(state)
  })

  it('fills empty mathml on math and math-inline nodes, leaving svg stripped', async () => {
    const state = parse(
      lexicalBodyWith([
        { type: 'math', version: 1, tex: 'E=mc^2', mathml: '', svg: '' },
        lexicalParagraph('p'),
        { type: 'math-inline', version: 1, tex: 'x^2', mathml: '', svg: '' },
      ]),
    )
    await prerenderLexicalEditorState(state, ports)
    expect(at(state, 0).mathml).toBe('<math data-display="block">server:E=mc^2</math>')
    expect(at(state, 2).mathml).toBe('<math data-display="inline">server:x^2</math>')
    expect(at(state, 0).svg).toBe('')
    expect(at(state, 2).svg).toBe('')
  })

  it('skips math nodes with empty tex or already-filled mathml', async () => {
    const state = parse(
      lexicalBodyWith([
        { type: 'math', version: 1, tex: '', mathml: '', svg: '' },
        { type: 'math', version: 1, tex: 'y', mathml: '<math>kept</math>', svg: '' },
      ]),
    )
    await prerenderLexicalEditorState(state, ports)
    expect(at(state, 0).mathml).toBe('')
    expect(at(state, 1).mathml).toBe('<math>kept</math>')
  })

  it('fills empty highlightedHtml on codeblock nodes and falls back to text lang', async () => {
    const state = parse(
      lexicalBodyWith([
        {
          type: 'codeblock',
          version: 1,
          code: 'const a = 1',
          language: 'typescript',
          caption: '',
          highlightedHtml: '',
        },
        { type: 'codeblock', version: 1, code: 'x', language: 'brainfuck', caption: '', highlightedHtml: '' },
        {
          type: 'codeblock',
          version: 1,
          code: 'y',
          language: 'typescript',
          caption: '',
          highlightedHtml: '<pre>kept</pre>',
        },
        { type: 'codeblock', version: 1, code: '', language: '', caption: '', highlightedHtml: '' },
      ]),
    )
    await prerenderLexicalEditorState(state, ports)
    expect(at(state, 0).highlightedHtml).toBe('<pre data-lang="typescript">server:const a = 1</pre>')
    expect(at(state, 1).highlightedHtml).toBe('<pre data-lang="text">server:x</pre>')
    expect(at(state, 2).highlightedHtml).toBe('<pre>kept</pre>')
    expect(at(state, 3).highlightedHtml).toBe('')
  })

  it('reaches nodes nested inside element containers', async () => {
    const state = parse(
      lexicalBodyWith([
        {
          type: 'extended-quote',
          version: 1,
          direction: 'ltr',
          format: '',
          indent: 0,
          children: [{ type: 'math-inline', version: 1, tex: 'z', mathml: '', svg: '' }],
        },
      ]),
    )
    await prerenderLexicalEditorState(state, ports)
    expect(at(state, 0, 0).mathml).toBe('<math data-display="inline">server:z</math>')
  })
})
