import { COMMENT_EDITOR_NODES } from '@kobato/comments/editor/comment-editor-nodes'
import { COMMENT_MARKDOWN_TRANSFORMERS } from '@kobato/comments/editor/comment-markdown-transformers'
import { DEFAULT_TRANSFORMERS } from '@kobato/inkling'
import { describe, expect, it } from 'vitest'

describe('COMMENT_MARKDOWN_TRANSFORMERS', () => {
  it('equals the default transformer set filtered to the comment node set', () => {
    const registeredNodeClasses = new Set<unknown>(COMMENT_EDITOR_NODES.filter((entry) => typeof entry === 'function'))
    const expected = DEFAULT_TRANSFORMERS.filter(
      (transformer) =>
        !('dependencies' in transformer) || transformer.dependencies.every((klass) => registeredNodeClasses.has(klass)),
    )
    expect(COMMENT_MARKDOWN_TRANSFORMERS).toEqual(expected)
  })
})
