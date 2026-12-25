import type { CommentEditorState } from '@kobato/api/floor/lexical/comment-schema'
import type { LexicalNodeJson } from '@kobato/api/floor/lexical/node-catalog'

import { visitLexicalNodes } from '@kobato/api/floor/lexical/walk'

export function downgradeLegacyCommentMath(state: CommentEditorState): CommentEditorState {
  let hasMath = false
  visitLexicalNodes(state, (node) => {
    if (node.type === 'math' || node.type === 'math-inline') {
      hasMath = true
    }
  })
  if (!hasMath) {
    return state
  }
  const copy = structuredClone(state)
  rewriteChildren(copy.root.children)
  return copy
}

function rewriteChildren(children: LexicalNodeJson[]): void {
  for (let i = 0; i < children.length; i++) {
    const downgraded = downgradeNode(children[i])
    rewriteNodeChildren(downgraded)
    children[i] = downgraded
  }
}

function rewriteNodeChildren(node: LexicalNodeJson): void {
  if ('children' in node) {
    rewriteChildren(node.children)
  }
}

function downgradeNode(node: LexicalNodeJson): LexicalNodeJson {
  if (node.type === 'math') {
    return {
      type: 'codeblock',
      version: 1,
      code: node.tex,
      language: 'math',
      caption: '',
      highlightedHtml: '',
    }
  }
  if (node.type === 'math-inline') {
    return {
      type: 'extended-text',
      version: 1,
      detail: 0,
      format: 0,
      mode: 'normal',
      style: '',
      text: `$${node.tex}$`,
    }
  }
  return node
}
