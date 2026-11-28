import type { CommentEditorState } from '@kobato/base/lexical/comment-schema'
import type { InklingHostComposerProps } from '@kobato/inkling/host-composer'
import type { ComponentProps } from 'react'

import { EMPTY_COMMENT_EDITOR_STATE } from '@kobato/base/lexical/comment-schema'
import { visitLexicalNodes } from '@kobato/base/lexical/walk'
import { unsafeCast } from '@kobato/base/utils/unsafe-cast'
import { CommentBodyEditor } from '@kobato/comments/CommentBodyEditor'
import { COMMENT_EDITOR_NODES } from '@kobato/comments/editor/comment-editor-nodes'
import { COMMENT_MARKDOWN_TRANSFORMERS } from '@kobato/comments/editor/comment-markdown-transformers'
import { CARDLESS_CORE_PLUGINS } from '@kobato/inkling/cardless-core-plugins'
import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const composerProps: { current: InklingHostComposerProps | null } = { current: null }
const surfaceProps: { current: Record<string, unknown> | null } = { current: null }

vi.mock('@kobato/inkling/host-composer', () => ({
  default: vi.fn((props: InklingHostComposerProps) => {
    composerProps.current = props
    return props.children
  }),
}))

vi.mock('@kobato/inkling/surface', () => ({
  default: vi.fn((props: Record<string, unknown>) => {
    surfaceProps.current = props
    return <div data-testid="surface" />
  }),
}))

const LABELS = { 'placeholder.editor': 'HOST labels' }

function renderEditor(props: Partial<ComponentProps<typeof CommentBodyEditor>> = {}) {
  render(<CommentBodyEditor initialBody={EMPTY_COMMENT_EDITOR_STATE} bodyKey="c1" onBodyChange={() => {}} {...props} />)
}

function nodeTypes(body: unknown): string[] {
  const types: string[] = []
  visitLexicalNodes(unsafeCast<CommentEditorState>(body), (node) => {
    types.push(node.type)
  })
  return types.sort()
}

beforeEach(() => {
  composerProps.current = null
  surfaceProps.current = null
})

describe('CommentBodyEditor — host constants', () => {
  it('binds the trimmed node set and the comment ui-prefs to the host composer', () => {
    renderEditor()
    expect(composerProps.current?.nodes).toBe(COMMENT_EDITOR_NODES)
    expect(composerProps.current?.isEmojiEnabled).toBe(false)
    expect(composerProps.current?.codeEditor).toBe('plain')
    expect(composerProps.current?.labels).toBeUndefined()
  })

  it('passes the host labels through untouched', () => {
    renderEditor({ labels: LABELS })
    expect(composerProps.current?.labels).toBe(LABELS)
  })

  it('mounts the cardless core plugin list and the comment markdown transformers on the surface', () => {
    renderEditor()
    expect(surfaceProps.current?.corePlugins).toBe(CARDLESS_CORE_PLUGINS)
    expect(surfaceProps.current?.markdownTransformers).toBe(COMMENT_MARKDOWN_TRANSFORMERS)
    expect(surfaceProps.current?.isSnippetsEnabled).toBe(false)
    expect(surfaceProps.current?.isDragEnabled).toBe(false)
  })
})

describe('CommentBodyEditor — seed', () => {
  it('seeds the composer with the validated body and its legacy math downgraded', () => {
    renderEditor({
      initialBody: unsafeCast<CommentEditorState>({
        root: {
          type: 'root',
          version: 1,
          direction: 'ltr',
          format: '',
          indent: 0,
          children: [{ type: 'math', version: 1, tex: 'x^2', mathml: '', svg: '' }],
        },
      }),
    })
    const seeded = composerProps.current?.initialEditorState
    expect(nodeTypes(seeded)).toContain('codeblock')
    expect(nodeTypes(seeded)).not.toContain('math')
  })

  it('falls back to the empty comment state when the stored body is invalid', () => {
    renderEditor({ initialBody: unsafeCast<CommentEditorState>({ root: { type: 'root', version: 1 } }) })
    expect(composerProps.current?.initialEditorState).toBe(EMPTY_COMMENT_EDITOR_STATE)
  })
})
