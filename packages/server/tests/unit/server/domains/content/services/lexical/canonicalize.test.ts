import { MAX_TREE_DEPTH } from '@kobato/api/floor/lexical/schema'
import { describe, expect, it, vi } from 'vitest'

import { assertInstance } from '../../../../../../utils/assert'

vi.mock('katex', () => ({
  default: {
    renderToString: (tex: string) => `<math>server:${tex}</math>`,
  },
}))
vi.mock('katex/contrib/mhchem', () => ({}))
vi.mock('../../../../../../../src/infra/lexical/shiki', () => ({
  SHIKI_THEMES: { light: 'github-light', dark: 'github-dark' },
  SHIKI_SUPPORTED_LANGUAGES: new Set(['typescript', 'text']),
  createShikiHighlighter: () =>
    Promise.resolve({
      codeToHtml: (code: string) => `<pre>server:${code}</pre>`,
    }),
  shikiTransformers: () => [],
}))

import { canonicalizeLexicalEditorState } from '../../../../../../../src/domains/content/services/lexical/canonicalize'
import { DomainError, toWireError } from '../../../../../../../src/infra/http/errors'
import { createServerTranslator } from '../../../../../../../src/infra/i18n'
import {
  emptyLexicalBody,
  lexicalBodyWith,
  lexicalMusicPlayer,
  lexicalParagraph,
} from '../../../../../../utils/lexical'

describe('content/services/lexical/canonicalize — canonicalizeLexicalEditorState', () => {
  it('returns the validated state for valid input', async () => {
    const state = await canonicalizeLexicalEditorState(lexicalBodyWith([lexicalParagraph('Hello world')]))
    expect(state.root.children).toHaveLength(1)
    expect(state.root.children[0]).toMatchObject({ type: 'paragraph' })
  })

  it('accepts an empty body', async () => {
    const state = await canonicalizeLexicalEditorState(emptyLexicalBody())
    expect(state.root.children).toEqual([])
  })

  it('rejects non-state input with a BAD_REQUEST DomainError', async () => {
    const error = await canonicalizeLexicalEditorState(42).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(DomainError)
    expect(error).toMatchObject({
      code: 'BAD_REQUEST',
      descriptor: { messageKey: 'content.error.invalidBody' },
    })
  })

  it('rejects a non-Lexical array body', async () => {
    const error = await canonicalizeLexicalEditorState([{ _type: 'block', _key: 'b1', children: [] }]).catch(
      (e: unknown) => e,
    )
    expect(error).toBeInstanceOf(DomainError)
    expect(error).toMatchObject({ code: 'BAD_REQUEST' })
  })

  it('carries a Zod default inside the body as a localized issue', async () => {
    const error = await canonicalizeLexicalEditorState(lexicalBodyWith([{ type: 'paragraph', version: 1 }])).catch(
      (e: unknown) => e,
    )
    expect(error).toBeInstanceOf(DomainError)
    const failure = assertInstance(error, DomainError)
    expect(Array.isArray(failure.issues)).toBe(true)
    for (const issue of failure.issues ?? []) {
      expect('messageKey' in issue && typeof issue.messageKey === 'string').toBe(true)
      expect(issue.path === undefined || issue.path.every((segment) => typeof segment === 'string')).toBe(true)
    }

    const wire = toWireError(failure, createServerTranslator('zh-CN'))
    expect(wire.issues?.map((issue) => issue.message)).toContain('请填写此项。')
  })

  it('carries a body policy message as a typed descriptor with its params', async () => {
    let nested: Record<string, unknown> = { type: 'paragraph', version: 1 }
    for (let depth = 0; depth <= MAX_TREE_DEPTH; depth += 1) {
      nested = { type: 'blockquote', version: 1, children: [nested] }
    }
    const error = await canonicalizeLexicalEditorState(lexicalBodyWith([nested])).catch((e: unknown) => e)
    const failure = assertInstance(error, DomainError)

    const issue = failure.issues?.find(
      (candidate) => 'messageKey' in candidate && candidate.messageKey === 'validation.body.treeTooDeep',
    )
    expect(issue).toMatchObject({ params: { max: MAX_TREE_DEPTH } })
    const wire = toWireError(failure, createServerTranslator('zh-CN'))
    expect(wire.issues?.map((candidate) => candidate.message)).toContain(`内容嵌套过深（最多 ${MAX_TREE_DEPTH} 层）。`)
  })

  it('carries the unsafe link protocol message as a typed descriptor', async () => {
    const unsafeLink = {
      type: 'link',
      version: 1,
      url: 'javascript:alert(1)',
      target: null,
      rel: null,
      title: null,
      children: [{ type: 'extended-text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text: 'click' }],
      direction: 'ltr',
      format: '',
      indent: 0,
    }
    const paragraph = { type: 'paragraph', version: 1, children: [unsafeLink], direction: 'ltr', format: '', indent: 0 }
    const error = await canonicalizeLexicalEditorState(lexicalBodyWith([paragraph])).catch((e: unknown) => e)
    const failure = assertInstance(error, DomainError)

    const wire = toWireError(failure, createServerTranslator('zh-CN'))
    expect(wire.issues?.map((candidate) => candidate.message)).toContain(
      '链接不能使用 javascript:、data: 或 vbscript: 协议。',
    )
  })

  describe('strips server-owned artifact slots', () => {
    it('drops client highlightedHtml/mathml/svg and recomputes them server-side', async () => {
      const state = await canonicalizeLexicalEditorState(
        lexicalBodyWith([
          {
            type: 'codeblock',
            version: 1,
            code: 'const x = 1',
            language: 'typescript',
            caption: '',
            highlightedHtml: '<span>client-code</span>',
          },
          { type: 'math', version: 1, tex: 'x^2', mathml: '<math>client-mathml</math>', svg: '<svg>client-svg</svg>' },
          { type: 'math-inline', version: 1, tex: 'y', mathml: '<math>client-inline</math>', svg: '<svg>c</svg>' },
        ]),
      )

      const [code, math, inline] = state.root.children as Record<string, unknown>[]
      expect(code!.highlightedHtml).toBe('<pre>server:const x = 1</pre>')
      expect(math!.mathml).toBe('<math>server:x^2</math>')
      expect(math!.svg).toBe('')
      expect(inline!.mathml).toBe('<math>server:y</math>')
      expect(inline!.svg).toBe('')
    })

    it('deletes the music-player meta snapshot keys (the snapshot pass re-embeds them later)', async () => {
      const state = await canonicalizeLexicalEditorState(
        lexicalBodyWith([
          lexicalMusicPlayer('p1', { name: 'forged', artist: 'forged', cover: 'x', audioUrl: 'x', lyric: 'x' }),
        ]),
      )

      const node = state.root.children[0] as Record<string, unknown>
      expect(node.playerId).toBe('p1')
      for (const key of ['name', 'artist', 'cover', 'audioUrl', 'lyric']) {
        expect(node).not.toHaveProperty(key)
      }
    })

    it('recomputes even when the client passed empty slots', async () => {
      const state = await canonicalizeLexicalEditorState(
        lexicalBodyWith([{ type: 'math', version: 1, tex: 'a+b', mathml: '', svg: '' }]),
      )
      expect((state.root.children[0] as Record<string, unknown>).mathml).toBe('<math>server:a+b</math>')
    })
  })
})
