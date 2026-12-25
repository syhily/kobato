import type { EditorConfig, SerializedElementNode } from 'lexical'

import { $createParagraphNode, addClassNamesToElement, ElementNode } from 'lexical'

export class AsideNode extends ElementNode {
  static getType() {
    return 'aside'
  }

  static clone(node: AsideNode) {
    return new this(node.__key)
  }

  static get urlTransformMap() {
    return {}
  }

  static importJSON(serializedNode: SerializedElementNode) {
    return new this().updateFromJSON(serializedNode)
  }

  exportJSON() {
    return {
      ...super.exportJSON(),
      type: 'aside',
      version: 1,
    }
  }

  static importDOM() {
    return {
      blockquote: () => ({
        conversion: (domNode: HTMLElement) =>
          domNode.classList.contains('inkling-blockquote-alt') ? { node: new AsideNode() } : null,
        priority: 0 as const,
      }),
    }
  }

  createDOM(config: EditorConfig) {
    const element = document.createElement('aside')
    const asideClassNames: unknown = config.theme.aside
    addClassNamesToElement(element, typeof asideClassNames === 'string' ? asideClassNames : undefined)
    return element
  }

  updateDOM() {
    return false
  }

  isInline() {
    return false
  }

  extractWithChild() {
    return true
  }

  insertNewAfter() {
    const newBlock = $createParagraphNode()
    const direction = this.getDirection()
    newBlock.setDirection(direction)
    this.insertAfter(newBlock)
    return newBlock
  }

  collapseAtStart() {
    const paragraph = $createParagraphNode()
    const children = this.getChildren()
    children.forEach((child) => paragraph.append(child))
    this.replace(paragraph)
    return true
  }
}

export function $createAsideNode() {
  return new AsideNode()
}

export function $isAsideNode(node: unknown): node is AsideNode {
  return node instanceof AsideNode
}
