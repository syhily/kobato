import type { MultilineElementTransformer } from '@lexical/markdown'

import { $createCodeBlockNode, $isCodeBlockNode, CodeBlockNode } from '../nodes/CodeBlockNode'
import { codeBlockFence, stripFenceLines } from './card-shortcuts'
import { FENCE_END_REGEXP, FENCE_IMPORT_REGEXP } from './grammar'

export const CODE_FENCE: MultilineElementTransformer = {
  dependencies: [CodeBlockNode],
  export: (node) => {
    if (!$isCodeBlockNode(node)) {
      return null
    }
    return codeBlockFence(node.language, node.code)
  },
  regExpEnd: FENCE_END_REGEXP,
  regExpStart: FENCE_IMPORT_REGEXP,
  replace: (rootNode, _children, startMatch, _endMatch, linesInBetween, _isImport) => {
    rootNode.append($createCodeBlockNode({ code: stripFenceLines(linesInBetween), language: startMatch[1] }))
  },
  type: 'multiline-element',
}
