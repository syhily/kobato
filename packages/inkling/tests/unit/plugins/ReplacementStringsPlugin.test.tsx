import { ExtendedTextNode, extendedTextNodeReplacement } from '@kobato/document/nodes/base/nodes/ExtendedTextNode'
import { TKNode } from '@kobato/document/nodes/base/nodes/TKNode'
import CardContext from '@kobato/inkling/context/CardContext'
import { TKHandleContext } from '@kobato/inkling/context/TKHandleContext'
import { createTKHandle } from '@kobato/inkling/plugins/behaviour/tk-handle'
import ReplacementStringsPlugin from '@kobato/inkling/plugins/ReplacementStringsPlugin'
import { tick, updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { LexicalExtensionComposer } from '@lexical/react/LexicalExtensionComposer'
import { LexicalNestedComposer } from '@lexical/react/LexicalNestedComposer'
import { render } from '@testing-library/react'
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $isElementNode,
  $isTextNode,
  createEditor,
  defineExtension,
} from 'lexical'
import { type ContextType, type ReactNode, useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'

const NESTED_NODES = [ExtendedTextNode, extendedTextNodeReplacement, TKNode]

const cardContextValue: ContextType<typeof CardContext> = {
  captionHasFocus: false,
  nodeKey: 'card-1',
  setCaptionHasFocus: () => undefined,
}

function TestWrapper({ children }: { children: ReactNode }) {
  const [tkHandle] = useState(createTKHandle)
  const [extension] = useState(() =>
    defineExtension({
      name: 'test',
      namespace: 'test',
      nodes: NESTED_NODES,
      onError: () => undefined,
      theme: {},
    }),
  )
  return (
    <LexicalExtensionComposer extension={extension} contentEditable={null}>
      <TKHandleContext.Provider value={tkHandle}>
        <CardContext.Provider value={cardContextValue}>{children}</CardContext.Provider>
      </TKHandleContext.Provider>
    </LexicalExtensionComposer>
  )
}

describe('ReplacementStringsPlugin in nested editors', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>'
  })

  it('formats {first_name} as code in a nested editor', async () => {
    const parentEditor = createEditor({
      namespace: 'parent',
      nodes: NESTED_NODES,
      onError: () => undefined,
    })

    const nestedEditor = createEditor({
      namespace: 'nested',
      nodes: NESTED_NODES,
      parentEditor,
      onError: () => undefined,
    })

    render(
      <TestWrapper>
        <LexicalNestedComposer initialEditor={nestedEditor}>
          <ReplacementStringsPlugin />
        </LexicalNestedComposer>
      </TestWrapper>,
    )

    await tick()

    await updateEditor(nestedEditor, () => {
      const root = $getRoot()
      root.clear()
      const paragraph = $createParagraphNode()
      paragraph.append($createTextNode('Hello {first_name}!'))
      root.append(paragraph)
    })

    nestedEditor.getEditorState().read(() => {
      const root = $getRoot()
      const paragraph = root.getFirstChild()
      expect(paragraph).not.toBeNull()
      if (!$isElementNode(paragraph)) {
        throw new Error('Expected a paragraph node')
      }
      const nodes = paragraph.getChildren()
      expect(nodes.length).toBeGreaterThanOrEqual(1)

      const codeNode = nodes.find((node) => $isTextNode(node) && node.hasFormat('code'))
      expect($isTextNode(codeNode)).toBe(true)
      if (!$isTextNode(codeNode)) {
        throw new Error('Expected a formatted text node')
      }
      expect(codeNode.getTextContent()).toBe('{first_name}')
    })
  })
})
