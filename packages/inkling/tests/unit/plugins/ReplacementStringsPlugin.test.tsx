import { ExtendedTextNode, extendedTextNodeReplacement } from '@kobato/document/nodes/base/nodes/ExtendedTextNode'
import { TKNode } from '@kobato/document/nodes/base/nodes/TKNode'
import { $createParagraphNode, $createTextNode, $getRoot, $isElementNode, $isTextNode, createEditor } from 'lexical'
import { describe, expect, it } from 'vitest'

import ReplacementStringsPlugin from '../../../src/plugins/ReplacementStringsPlugin'
import { renderInComposer } from '../../utils/composer-kit'
import { updateEditor } from '../../utils/test-editor'

const NESTED_NODES = [ExtendedTextNode, extendedTextNodeReplacement, TKNode]

describe('ReplacementStringsPlugin in nested editors', () => {
  it('formats {first_name} as code in a nested editor', async () => {
    const kit = await renderInComposer({ barePlugins: [] })

    const nestedEditor = createEditor({
      namespace: 'nested',
      nodes: NESTED_NODES,
      parentEditor: kit.editor,
      onError: () => undefined,
    })

    kit.renderNestedEditor(nestedEditor, <ReplacementStringsPlugin />)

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
