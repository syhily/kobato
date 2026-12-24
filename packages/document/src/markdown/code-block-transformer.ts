import type { ElementNode, LexicalNode } from 'lexical'

import { $insertCodeBlockForShortcut, codeBlockFence } from '@kobato/document/markdown/card-shortcuts'
import { FENCE_TRANSFORMER_REGEXP } from '@kobato/document/markdown/grammar'
import { $isCodeBlockNode, CodeBlockNode } from '@kobato/document/nodes/CodeBlockNode'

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
