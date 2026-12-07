import { $isImageNode } from '@kobato/document/nodes/ImageNode'
import { useCardMenu } from '@kobato/inkling/hooks/useCardMenu'
import { renderInComposer, type ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import { tick, updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { act } from '@testing-library/react'
import { $createParagraphNode, $getRoot } from 'lexical'
import { describe, expect, it } from 'vitest'

async function placeCaret(editor: ComposerKit['editor']) {
  await updateEditor(editor, () => {
    const root = $getRoot()
    root.clear()
    const paragraph = $createParagraphNode()
    root.append(paragraph)
    paragraph.select()
  })
}

function readInsertedImage(editor: ComposerKit['editor']) {
  return editor.getEditorState().read(() => {
    const node = $getRoot()
      .getChildren()
      .find((child) => $isImageNode(child))
    if (!$isImageNode(node)) {
      return undefined
    }
    return { triggerFileDialog: node.__triggerFileDialog, src: node.src }
  })
}

describe('card declaration menu data → CardInsertPlugin', () => {
  async function insertImageEntry(query: string, commandParams?: string[]) {
    const kit = await renderInComposer()
    await placeCaret(kit.editor)

    const { result } = kit.renderHook(() => useCardMenu(kit.editor, query, { commandParams }))
    const item = result.current.cardMenu.items.find((entry) => entry.label === 'Image')
    expect(item).toBeDefined()

    act(() => {
      result.current.insert(item!.insertCommand!, item)
    })
    await tick()
    return { item: item!, kit }
  }

  it("constructs the image from the declaration's insertParams (__triggerFileDialog)", async () => {
    const { item, kit } = await insertImageEntry('image')

    expect(item.insertParams).toEqual({ triggerFileDialog: true })

    const image = readInsertedImage(kit.editor)
    expect(image).toEqual({ triggerFileDialog: true, src: '' })
  })

  it('maps a typed slash param through the declaration queryParams onto the constructed image', async () => {
    const { item, kit } = await insertImageEntry('image', ['https://example.com/typed.png'])

    expect(item.queryParams).toEqual(['src'])

    expect(readInsertedImage(kit.editor)).toEqual({
      triggerFileDialog: false,
      src: 'https://example.com/typed.png',
    })
  })
})
