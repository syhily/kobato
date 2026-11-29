import type { Transformer } from '@lexical/markdown'

import { unsafeCast } from '@kobato/base/utils/unsafe-cast'
import { COMMENT_EDITOR_NODES as COMPOSER_EDITOR_NODES } from '@kobato/comments/editor/comment-editor-nodes'
import { COMMENT_MARKDOWN_TRANSFORMERS as COMPOSER_MARKDOWN_TRANSFORMERS } from '@kobato/comments/editor/comment-markdown-transformers'
import { COMMENT_EDITOR_NODES, COMMENT_MARKDOWN_TRANSFORMERS } from '@kobato/inkling/headless'
import { describe, expect, it } from 'vitest'

type NodeEntry = { getType?: () => string; replace?: { getType?: () => string } }

function nodeTypeNames(nodes: readonly unknown[]): string[] {
  return nodes.map((entry) => {
    const klass = unsafeCast<NodeEntry>(entry)
    if (typeof klass.getType === 'function') {
      return klass.getType()
    }
    return klass.replace?.getType?.() ?? ''
  })
}

function transformerKeys(transformers: readonly Transformer[]): string[] {
  return transformers.map((transformer) => {
    if ('tag' in transformer) {
      return transformer.tag
    }
    if ('regExp' in transformer) {
      return String(transformer.regExp)
    }
    return String(unsafeCast<{ regExpStart: RegExp }>(transformer).regExpStart)
  })
}

describe('comment profile parity (temporary until editor/** is deleted)', () => {
  it('the inkling profile registers the same node type names as the composer node set', () => {
    expect(nodeTypeNames(COMMENT_EDITOR_NODES)).toEqual(nodeTypeNames(COMPOSER_EDITOR_NODES))
  })

  it('the inkling profile lists the same transformer tags as the composer transformer list', () => {
    expect(transformerKeys(COMMENT_MARKDOWN_TRANSFORMERS)).toEqual(transformerKeys(COMPOSER_MARKDOWN_TRANSFORMERS))
  })
})
