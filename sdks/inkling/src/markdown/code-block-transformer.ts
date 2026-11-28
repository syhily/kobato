import type { ElementNode, LexicalNode } from 'lexical'

import { $insertCodeBlockForShortcut, codeBlockFence } from '@kobato/inkling-internal/markdown/card-shortcuts'
import { FENCE_TRANSFORMER_REGEXP } from '@kobato/inkling-internal/markdown/grammar'
import { $isCodeBlockNode, CodeBlockNode } from '@kobato/inkling-internal/nodes/CodeBlockNode'

export const CODE_BLOCK = {
  dependencies: [CodeBlockNode],
  export: (node: LexicalNode) => {
    if (!$isCodeBlockNode(node)) {
      return null
    }
    return codeBlockFence(node.language, node.getTextContent())
  },

  regExp: FENCE_TRANSFORMER_REGEXP,
  replace: (parentNode: ElementNode, _children: LexicalNode[], match: string[]) => {
    $insertCodeBlockForShortcut(parentNode, match[1])
  },
  type: 'element' as const,
}
