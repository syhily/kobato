import type { CommentEditorState } from '@kobato/api/floor/lexical/comment-schema'

import { commentEditorStateSchema } from '@kobato/api/floor/lexical/comment-schema'
import { COMMENT_NODE_TYPES } from '@kobato/api/floor/lexical/node-whitelist'
import { lexicalNodeTextContent, visitLexicalNodes } from '@kobato/api/floor/lexical/walk'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { commentStateToMarkdown, markdownToCommentState } from '@kobato/document/headless/comment-markdown'
import { describe, expect, it } from 'vitest'
import { ZodError } from 'zod'

const DIALECT_CASES = [
  '**bold**',
  '*italic*',
  '~~strike~~',
  '`code`',
  '~sub~ ^sup^',
  '[docs](https://example.com/docs)',
  '> quoted',
  '- one\n- two',
  '1. one\n2. two',
  '```ts\nconst a = 1\n```',
  'paragraph one\n\nparagraph two',
  'first line\nsecond line',
]

const UNSUPPORTED_CASES = ['# heading', '| a | b |\n| - | - |\n| 1 | 2 |', '![alt](src)', '<b>x</b>']

function collectTypes(state: CommentEditorState): string[] {
  const types: string[] = []
  visitLexicalNodes(state, (node) => {
    types.push(node.type)
  })
  return types
}

function collectTexts(state: CommentEditorState): string[] {
  const texts: string[] = []
  visitLexicalNodes(state, (node) => {
    const text = unsafeCast<{ text?: unknown }>(node).text
    if (typeof text === 'string') {
      texts.push(text)
    }
  })
  return texts
}

interface LinkShape {
  url: string
  text: string
}

function collectLinks(state: CommentEditorState): LinkShape[] {
  const links: LinkShape[] = []
  visitLexicalNodes(state, (node) => {
    if (node.type !== 'link') {
      return
    }
    links.push({ url: unsafeCast<{ url: string }>(node).url, text: lexicalNodeTextContent(node) })
  })
  return links
}

describe('markdownToCommentState', () => {
  it('produces only comment node types and a state the comment schema accepts', async () => {
    for (const markdown of [...DIALECT_CASES, ...UNSUPPORTED_CASES]) {
      const state = await markdownToCommentState(markdown)
      const types = collectTypes(state)
      expect(types.length, markdown).toBeGreaterThan(0)
      for (const type of types) {
        expect(COMMENT_NODE_TYPES, `${markdown} produced ${type}`).toContain(type)
      }
      expect(commentEditorStateSchema.safeParse(state).success, markdown).toBe(true)
    }
  })

  it('a blank line separates two paragraphs', async () => {
    const state = await markdownToCommentState('paragraph one\n\nparagraph two')
    expect(state.root.children.map((child) => child.type)).toEqual(['paragraph', 'paragraph'])
  })

  it('a single newline inside a paragraph becomes a linebreak node', async () => {
    const state = await markdownToCommentState('first line\nsecond line')
    expect(state.root.children).toHaveLength(1)
    expect(collectTypes(state)).toContain('linebreak')
  })

  it('a heading stays literal text', async () => {
    const state = await markdownToCommentState('# heading')
    expect(collectTypes(state)).toEqual(['paragraph', 'extended-text'])
    expect(collectTexts(state)).toEqual(['# heading'])
    expect(commentStateToMarkdown(state)).toBe('# heading')
  })

  it('a GFM table stays literal text', async () => {
    const markdown = '| a | b |\n| - | - |\n| 1 | 2 |'
    const state = await markdownToCommentState(markdown)
    expect(collectTypes(state)).not.toContain('table')
    expect(commentStateToMarkdown(state)).toBe(markdown)
  })

  it('an image produces no image node and re-exports verbatim', async () => {
    const markdown = '![alt](src)'
    const state = await markdownToCommentState(markdown)
    expect(collectTypes(state)).not.toContain('image')
    expect(commentStateToMarkdown(state)).toBe(markdown)
  })

  it('raw HTML stays literal text and exports without raw HTML', async () => {
    const state = await markdownToCommentState('<b>x</b>')
    expect(collectTexts(state)).toEqual(['<b>x</b>'])
    const exported = commentStateToMarkdown(state)
    expect(exported).not.toContain('<b>')
    expect(commentStateToMarkdown(await markdownToCommentState(exported))).toBe(exported)
  })
})

describe('comment dialect round-trip', () => {
  it.each(DIALECT_CASES.map((markdown, index) => [index, markdown] as const))(
    'case %i re-exports verbatim',
    async (_index, markdown) => {
      expect(commentStateToMarkdown(await markdownToCommentState(markdown))).toBe(markdown)
    },
  )

  it('a fenced code block imports with its language', async () => {
    const state = await markdownToCommentState('```ts\nconst a = 1\n```')
    expect(state.root.children).toHaveLength(1)
    const block = unsafeCast<{ code: string; language: string }>(state.root.children[0])
    expect(block.code).toBe('const a = 1')
    expect(block.language).toBe('ts')
  })
})

describe('commentStateToMarkdown legacy shapes', () => {
  const LEGACY_COMMENT = unsafeCast<CommentEditorState>({
    root: {
      type: 'root',
      version: 1,
      direction: 'ltr',
      format: '',
      indent: 0,
      children: [
        {
          type: 'paragraph',
          version: 1,
          direction: 'ltr',
          format: '',
          indent: 0,
          children: [
            { type: 'extended-text', version: 1, detail: 0, format: 1, mode: 'normal', style: '', text: 'bold' },
            { type: 'extended-text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text: ' ' },
            { type: 'extended-text', version: 1, detail: 0, format: 2, mode: 'normal', style: '', text: 'ital' },
            { type: 'extended-text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text: ' ' },
            { type: 'extended-text', version: 1, detail: 0, format: 4, mode: 'normal', style: '', text: 'strike' },
            { type: 'extended-text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text: ' ' },
            { type: 'extended-text', version: 1, detail: 0, format: 16, mode: 'normal', style: '', text: 'code' },
            { type: 'extended-text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text: ' ' },
            {
              type: 'link',
              version: 1,
              url: 'https://example.com/docs',
              rel: null,
              target: null,
              title: null,
              direction: null,
              format: '',
              indent: 0,
              children: [
                { type: 'extended-text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text: 'docs' },
              ],
            },
            { type: 'extended-text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text: ' ' },
            {
              type: 'link',
              version: 1,
              url: 'https://example.com/other',
              rel: 'noopener',
              target: '_blank',
              title: null,
              direction: null,
              format: '',
              indent: 0,
              children: [
                { type: 'extended-text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text: 'other' },
              ],
            },
            { type: 'linebreak', version: 1 },
            { type: 'extended-text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text: 'tail' },
            { type: 'extended-text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text: ' ' },
            { type: 'math-inline', version: 1, tex: 'E=mc^2', mathml: '', svg: '' },
          ],
        },
        {
          type: 'extended-quote',
          version: 1,
          direction: 'ltr',
          format: '',
          indent: 0,
          children: [
            { type: 'extended-text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text: 'quoted' },
          ],
        },
        {
          type: 'list',
          version: 1,
          listType: 'bullet',
          start: 1,
          tag: 'ul',
          direction: null,
          format: '',
          indent: 0,
          children: [
            {
              type: 'listitem',
              version: 1,
              value: 1,
              direction: null,
              format: '',
              indent: 0,
              children: [
                { type: 'extended-text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text: 'one' },
              ],
            },
            {
              type: 'listitem',
              version: 1,
              value: 2,
              direction: null,
              format: '',
              indent: 0,
              children: [
                { type: 'extended-text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text: 'two' },
              ],
            },
            {
              type: 'listitem',
              version: 1,
              value: 3,
              direction: null,
              format: '',
              indent: 0,
              children: [
                {
                  type: 'list',
                  version: 1,
                  listType: 'number',
                  start: 1,
                  tag: 'ol',
                  direction: null,
                  format: '',
                  indent: 0,
                  children: [
                    {
                      type: 'listitem',
                      version: 1,
                      value: 1,
                      direction: null,
                      format: '',
                      indent: 1,
                      children: [
                        {
                          type: 'extended-text',
                          version: 1,
                          detail: 0,
                          format: 0,
                          mode: 'normal',
                          style: '',
                          text: 'nested',
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        { type: 'codeblock', version: 1, code: "console.log('hi')", language: 'ts', caption: '', highlightedHtml: '' },
        { type: 'math', version: 1, tex: '\\int_0^1 x\\,dx', mathml: '', svg: '' },
      ],
    },
  })

  it('exports the live-data shapes to the dialect', () => {
    const exported = commentStateToMarkdown(LEGACY_COMMENT)
    expect(exported).toContain('**bold**')
    expect(exported).toContain('*ital*')
    expect(exported).toContain('~~strike~~')
    expect(exported).toContain('`code`')
    expect(exported).toContain('[docs](https://example.com/docs)')
    expect(exported).toContain('[other](https://example.com/other)')
    expect(exported).toContain('tail')
    expect(exported).toContain('$E=mc^2$')
    expect(exported).toContain('> quoted')
    expect(exported).toContain('- one')
    expect(exported).toContain('1. nested')
    expect(exported).toContain("```ts\nconsole.log('hi')\n```")
    expect(exported).toContain('```math\n\\int_0^1 x\\,dx\n```')
  })

  it('re-imports the export to a state that exports the same markdown', async () => {
    const exported = commentStateToMarkdown(LEGACY_COMMENT)
    const reimported = await markdownToCommentState(exported)
    expect(commentEditorStateSchema.safeParse(reimported).success).toBe(true)
    expect(collectTypes(reimported)).not.toContain('math')
    expect(collectTypes(reimported)).not.toContain('math-inline')
    expect(commentStateToMarkdown(reimported)).toBe(exported)
  })
})

describe('markdownToCommentState autolinks', () => {
  it('links a bare scheme URL and exports it as a markdown link', async () => {
    const state = await markdownToCommentState('see https://example.com now')
    expect(collectLinks(state)).toEqual([{ url: 'https://example.com', text: 'https://example.com' }])
    expect(commentStateToMarkdown(state)).toBe('see [https://example.com](https://example.com) now')
  })

  it('links www. hosts, emails, and bare domains with the composer rules', async () => {
    const state = await markdownToCommentState('www.example.com/x and a@b.com and example.com')
    expect(collectLinks(state)).toEqual([
      { url: 'http://www.example.com/x', text: 'www.example.com/x' },
      { url: 'mailto:a@b.com', text: 'a@b.com' },
      { url: 'http://example.com', text: 'example.com' },
    ])
  })

  it('strips trailing punctuation and an unbalanced closing bracket from the match', async () => {
    const state = await markdownToCommentState('visit https://example.com/test).')
    expect(collectLinks(state)).toEqual([{ url: 'https://example.com/test', text: 'https://example.com/test' }])
    expect(collectTexts(state)).toContain(').')
  })

  it('does not link the text of a markdown link again', async () => {
    const state = await markdownToCommentState('[docs](https://example.com)')
    expect(collectTypes(state)).toEqual(['paragraph', 'link', 'extended-text'])
    expect(collectLinks(state)).toEqual([{ url: 'https://example.com', text: 'docs' }])
  })

  it('does not link inside a fenced code block', async () => {
    const state = await markdownToCommentState('```ts\nconst url = "https://example.com"\n```')
    expect(collectLinks(state)).toEqual([])
    expect(collectTypes(state)).toEqual(['codeblock'])
  })

  it('stores linked bare URLs as link nodes, never autolink nodes', async () => {
    for (const markdown of [...DIALECT_CASES, ...UNSUPPORTED_CASES]) {
      expect(collectTypes(await markdownToCommentState(markdown)), markdown).not.toContain('autolink')
    }
  })
})

describe('markdownToCommentState list depth gate', () => {
  function nestedList(depth: number): string {
    const lines: string[] = []
    for (let level = 0; level < depth; level += 1) {
      lines.push(`${'    '.repeat(level)}- item ${level + 1}`)
    }
    return lines.join('\n')
  }

  it('the last accepted depth returns a valid state', async () => {
    const state = await markdownToCommentState(nestedList(4))
    expect(commentEditorStateSchema.safeParse(state).success).toBe(true)
  })

  it('the first rejected depth throws the schema ZodError', async () => {
    await expect(markdownToCommentState(nestedList(5))).rejects.toThrow(ZodError)
  })
})

describe('idempotence', () => {
  it('export, re-import, and export again yields the same markdown', async () => {
    for (const markdown of [...DIALECT_CASES, ...UNSUPPORTED_CASES]) {
      const exported = commentStateToMarkdown(await markdownToCommentState(markdown))
      expect(commentStateToMarkdown(await markdownToCommentState(exported)), markdown).toBe(exported)
    }
  })
})
