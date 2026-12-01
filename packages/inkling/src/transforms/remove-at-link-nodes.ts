import type { LexicalEditor } from 'lexical'

import { AtLinkNode } from '@kobato/inkling/nodes/base/nodes/at-link/index'
import { registerNodeTransformIfPresent } from '@kobato/inkling/transforms/register-node-transform'
/* c8 ignore start */
import { $isTextNode } from 'lexical'
/* c8 ignore stop */

export function removeAtLinkNodesTransform(node: AtLinkNode) {
  const prevSibling = node.getPreviousSibling()
  const nextSibling = node.getNextSibling()

  if (prevSibling) {
    if ($isTextNode(prevSibling) && prevSibling.getTextContent().endsWith(' ')) {
      prevSibling.setTextContent(prevSibling.getTextContent().slice(0, -1))
    }
  } else if (nextSibling) {
    if ($isTextNode(nextSibling) && nextSibling.getTextContent().startsWith(' ')) {
      nextSibling.setTextContent(nextSibling.getTextContent().slice(1))
    }
  }

  node.remove()
}

export function registerRemoveAtLinkNodesTransform(editor: LexicalEditor) {
  return registerNodeTransformIfPresent(editor, AtLinkNode, removeAtLinkNodesTransform)
}
