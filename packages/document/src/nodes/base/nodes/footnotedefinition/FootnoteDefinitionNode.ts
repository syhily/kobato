import type { EditorState, LexicalEditor, LexicalNode } from 'lexical'

import type { DecoratorNodeProperty, NestedEditorSpec } from '../../card-specs'
import type { ExportDOMOptions } from '../../export-dom'

import BASIC_NODES from '../../../BasicNodes'
import { generateDecoratorNode, type DecoratorNodeData } from '../../generate-decorator-node'
import { createRenderContext } from '../../render-context'
import { parseFootnoteDefinitionSection } from './footnotedefinition-parser'
import { renderFootnoteDefinitionNode } from './footnotedefinition-renderer'

export const footnoteDefinitionNestedEditors = [
  {
    name: 'contentEditor',
    serializedKey: 'content',
    nodes: BASIC_NODES,
    cleanBasicHtml: { allowBr: true },
    nullable: true,
  },
] as const satisfies readonly NestedEditorSpec[]

const footnoteDefinitionProperties = [
  { name: 'content', default: '', urlType: 'html' },
  { name: 'targetKey', default: '' },
] as const satisfies readonly DecoratorNodeProperty[]

export type FootnoteDefinitionData = DecoratorNodeData<typeof footnoteDefinitionProperties>

export class BaseFootnoteDefinitionNode extends generateDecoratorNode({
  nodeType: 'footnotedefinition',
  properties: footnoteDefinitionProperties,
  hasEditMode: false,
}) {
  declare __contentEditor: LexicalEditor | null
  declare __contentEditorInitialState: EditorState | undefined

  static importDOM() {
    return parseFootnoteDefinitionSection(this)
  }

  getFootnoteIndex(): number {
    let index = 1
    let sibling: LexicalNode | null = this.getPreviousSibling()
    while (sibling) {
      if ($isFootnoteDefinitionNode(sibling)) {
        index += 1
      }
      sibling = sibling.getPreviousSibling()
    }
    return index
  }

  exportJSON() {
    return { ...super.exportJSON(), index: this.getFootnoteIndex() }
  }

  exportDOM(_editor: LexicalEditor, options: ExportDOMOptions = {}) {
    return renderFootnoteDefinitionNode(this, createRenderContext(options))
  }
}

export const $createBaseFootnoteDefinitionNode = (dataset: FootnoteDefinitionData = {}) => {
  return new BaseFootnoteDefinitionNode(dataset)
}

export function $isFootnoteDefinitionNode(node: unknown): node is BaseFootnoteDefinitionNode {
  return node instanceof BaseFootnoteDefinitionNode
}
