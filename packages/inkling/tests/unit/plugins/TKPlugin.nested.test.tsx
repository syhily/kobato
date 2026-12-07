import { ExtendedTextNode, extendedTextNodeReplacement } from '@kobato/document/nodes/base/nodes/ExtendedTextNode'
import { TKNode, $isTKNode } from '@kobato/document/nodes/base/nodes/TKNode'
import TKPlugin from '@kobato/inkling/plugins/TKPlugin'
import { renderInComposer } from '@kobato/inkling/tests/utils/composer-kit'
import { updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { $createParagraphNode, $createTextNode, $getRoot, $isElementNode, createEditor } from 'lexical'
import { describe, expect, it } from 'vitest'

const NESTED_NODES = [ExtendedTextNode, extendedTextNodeReplacement, TKNode]

describe('TKPlugin in nested editors', () => {
  it('creates a TKNode when typing TK in a nested editor', async () => {
    const kit = await renderInComposer({ barePlugins: [] })

    const nestedEditor = createEditor({
      namespace: 'nested',
      nodes: NESTED_NODES,
      parentEditor: kit.editor,
      onError: () => undefined,
    })

    kit.renderNestedEditor(nestedEditor, <TKPlugin />)

    await updateEditor(nestedEditor, () => {
      const root = $getRoot()
      root.clear()
      const paragraph = $createParagraphNode()
      paragraph.append($createTextNode('TK'))
      root.append(paragraph)
    })

    nestedEditor.getEditorState().read(() => {
      const root = $getRoot()
      const paragraph = root.getFirstChild()
      if (!$isElementNode(paragraph)) {
        throw new Error('Expected nested editor paragraph')
      }
      const firstNode = paragraph.getFirstChild()
      expect(firstNode).not.toBeNull()
      expect($isTKNode(firstNode)).toBe(true)
    })
  })
})
