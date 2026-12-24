import type { ElementNode, LexicalNode } from 'lexical'

import { $isCodeBlockNode, CodeBlockNode } from '../nodes/CodeBlockNode'
import { $insertCodeBlockForShortcut, codeBlockFence } from './card-shortcuts'
import { FENCE_TRANSFORMER_REGEXP } from './grammar'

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
