import { markdownToCommentState } from '@kobato/document/headless'
import {
  commentPlainText,
  isLegacyCommentState,
  toCommentMarkdown,
} from '@kobato/server/domains/engagement/comments/comment-body'
import { serializedEmptyCommentBody } from '@kobato/server/tests/utils/lexical'
import { describe, expect, it, vi } from 'vitest'

const LEGACY_BOLD_BODY = JSON.stringify({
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
        textFormat: 0,
        textStyle: '',
        children: [
          { type: 'extended-text', version: 1, detail: 0, format: 1, mode: 'normal', style: '', text: 'bold' },
          { type: 'extended-text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text: ' plain' },
        ],
      },
    ],
  },
})

describe('isLegacyCommentState', () => {
  it('detects a serialized comment editor state', () => {
    expect(isLegacyCommentState(LEGACY_BOLD_BODY)).toBe(true)
    expect(isLegacyCommentState(serializedEmptyCommentBody())).toBe(true)
  })

  it('treats markdown, non-JSON braces, and off-whitelist JSON as new-format', () => {
    expect(isLegacyCommentState('**bold** plain')).toBe(false)
    expect(isLegacyCommentState('{not json')).toBe(false)
    expect(
      isLegacyCommentState('{"root":{"type":"root","version":1,"children":[{"type":"heading","version":1}]}}'),
    ).toBe(false)
    expect(isLegacyCommentState('')).toBe(false)
  })
})

describe('toCommentMarkdown', () => {
  it('exports a legacy state to the comment markdown dialect', () => {
    expect(toCommentMarkdown(LEGACY_BOLD_BODY)).toBe('**bold** plain')
  })

  it('exports the empty legacy state to empty markdown', () => {
    expect(toCommentMarkdown(serializedEmptyCommentBody())).toBe('')
  })

  it('exports a legacy state with a code block and no DOM globals installed', () => {
    const legacyWithCodeBlock = JSON.stringify({
      root: {
        type: 'root',
        version: 1,
        direction: 'ltr',
        format: '',
        indent: 0,
        children: [
          {
            type: 'codeblock',
            version: 1,
            code: "console.log('hi')",
            language: 'ts',
            caption: '',
            highlightedHtml: '',
          },
        ],
      },
    })
    vi.stubGlobal('window', undefined)
    vi.stubGlobal('document', undefined)
    vi.stubGlobal('DOMParser', undefined)
    vi.stubGlobal('MutationObserver', undefined)
    vi.stubGlobal('getComputedStyle', undefined)
    try {
      expect(globalThis.document).toBeUndefined()
      expect(toCommentMarkdown(legacyWithCodeBlock)).toBe("```ts\nconsole.log('hi')\n```")
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('returns a markdown body unchanged', () => {
    expect(toCommentMarkdown('**bold** plain')).toBe('**bold** plain')
  })
})

describe('commentPlainText', () => {
  it('strips markdown markers to the comment text', async () => {
    expect(await commentPlainText('**bold** plain')).toBe('bold plain')
  })

  it('reads the empty legacy state as empty text', async () => {
    expect(await commentPlainText(serializedEmptyCommentBody())).toBe('')
  })

  it('reads a legacy state through the same definition', async () => {
    expect(await commentPlainText(LEGACY_BOLD_BODY)).toBe('bold plain')
  })
})

describe('markdownToCommentState through the headless DOM', () => {
  it('resolves a fenced code block in a Node environment', async () => {
    const state = await markdownToCommentState('```ts\nconst a = 1\n```')
    expect(state.root.children).toHaveLength(1)
  })
})
