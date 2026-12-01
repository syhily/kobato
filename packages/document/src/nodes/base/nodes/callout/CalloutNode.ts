import type { DecoratorNodeProperty, NestedEditorSpec } from '@kobato/document/nodes/base/card-specs'
import type { CardImportSpec } from '@kobato/document/nodes/base/import-spec'
import type { EditorState, LexicalEditor } from 'lexical'

import {
  generateDecoratorNode,
  type DecoratorNodeValueMap,
  type SerializedGeneratedDecoratorNode,
} from '@kobato/document/nodes/base/generate-decorator-node'
import { renderCalloutNode } from '@kobato/document/nodes/base/nodes/callout/callout-renderer'
import MINIMAL_NODES from '@kobato/document/nodes/MinimalNodes'

export const calloutNestedEditors = [
  {
    name: 'calloutTextEditor',
    serializedKey: 'calloutText',
    nodes: MINIMAL_NODES,
    cleanBasicHtml: { allowBr: true },
    nullable: true,
  },
] as const satisfies readonly NestedEditorSpec[]

export interface CalloutData {
  calloutText?: string
  calloutEmoji?: string
  backgroundColor?: string
}

interface CalloutEditorDataset {
  calloutTextEditor?: LexicalEditor
}

const calloutProperties = [
  { name: 'calloutText', default: '', wordCount: true },
  { name: 'calloutEmoji', default: '💡' },
  { name: 'backgroundColor', default: 'blue' },
] as const satisfies readonly DecoratorNodeProperty[]

export type SerializedCalloutNode = SerializedGeneratedDecoratorNode<DecoratorNodeValueMap<typeof calloutProperties>>

export const calloutImportSpec = {
  conversions: [
    {
      tag: 'div',
      priority: 1,
      guardClass: 'inkling-callout-card',
      reads: [
        { name: 'calloutText', kind: 'html', selector: '.inkling-callout-text', trim: true, fallback: '' },
        { name: 'calloutEmoji', kind: 'html', selector: '.inkling-callout-emoji', trim: true, fallback: '' },
        { name: 'backgroundColor', kind: 'classMap', classMap: [{ pattern: /inkling-callout-card-(\w+)/ }] },
      ],
    },
  ],
} satisfies CardImportSpec

export class BaseCalloutNode extends generateDecoratorNode({
  nodeType: 'callout',
  properties: calloutProperties,
  defaultRenderFn: renderCalloutNode,
  importSpec: calloutImportSpec,
}) {
  declare __calloutTextEditor: LexicalEditor | null
  declare __calloutTextEditorInitialState: EditorState | undefined

  constructor(
    { calloutText, calloutEmoji, backgroundColor, calloutTextEditor }: CalloutData & CalloutEditorDataset = {},
    key?: string,
  ) {
    super({ calloutText, calloutTextEditor }, key)
    this.__calloutEmoji = calloutEmoji ?? '💡'
    this.__backgroundColor = backgroundColor ?? 'blue'
  }
}

export function $isCalloutNode(node: unknown): node is BaseCalloutNode {
  return node instanceof BaseCalloutNode
}

export const $createBaseCalloutNode = (dataset: CalloutData = {}) => {
  return new BaseCalloutNode(dataset)
}
