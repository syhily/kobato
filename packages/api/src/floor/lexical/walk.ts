import type { LexicalNodeJson } from '@kobato/api/floor/lexical/node-catalog'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'

export function visitLexicalNodes(state: LexicalEditorState, visit: (node: LexicalNodeJson) => void): void {
  const stack: LexicalNodeJson[] = []
  for (let i = state.root.children.length - 1; i >= 0; i -= 1) {
    stack.push(state.root.children[i])
  }
  while (stack.length > 0) {
    const node = stack.pop()
    if (!node) {
      continue
    }
    visit(node)
    if ('children' in node) {
      const children = node.children
      if (Array.isArray(children)) {
        for (let i = children.length - 1; i >= 0; i -= 1) {
          stack.push(children[i])
        }
      }
    }
  }
}

export function lexicalNodeTextContent(node: LexicalNodeJson): string {
  if ('text' in node && typeof node.text === 'string') {
    return node.text
  }
  if (node.type === 'linebreak') {
    return '\n'
  }
  let out = ''
  if ('children' in node) {
    for (const child of node.children) {
      out += lexicalNodeTextContent(child)
    }
  }
  return out
}
