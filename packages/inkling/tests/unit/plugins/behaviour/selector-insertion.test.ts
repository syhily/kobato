import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { $isImageNode } from '@kobato/document/nodes/base/nodes/image/ImageNode'
import { $createImageNode, ImageNode, type ImageNodeInstance } from '@kobato/document/nodes/ImageNode'
import { createHeadlessEditor } from '@lexical/headless'
import { $createNodeSelection, $getRoot, $setSelection, type LexicalEditor } from 'lexical'
import { beforeEach, describe, expect, it } from 'vitest'

import { createCardPickerStore } from '../../../../src/plugins/behaviour/card-picker-store'
import { createCardSelectionStore } from '../../../../src/plugins/behaviour/card-selection-store'
import { registerCardCommands } from '../../../../src/plugins/behaviour/register-card-commands'
import {
  $insertFromSelectorDataset,
  INSERT_FROM_GIF_COMMAND,
  INSERT_FROM_LIBRARY_COMMAND,
  registerSelectorInsertCommands,
} from '../../../../src/plugins/behaviour/selector-insertion'
import { tick } from '../../../utils/test-editor'

describe('selector-insertion', () => {
  let editor: LexicalEditor

  beforeEach(() => {
    editor = createHeadlessEditor({
      nodes: [ImageNode],
      onError: (error) => {
        throw error
      },
    })
    registerCardCommands(editor, { store: createCardSelectionStore(), pickerStore: createCardPickerStore() })
    registerSelectorInsertCommands(editor)
  })

  function insertPlaceholder(): string {
    let key = ''
    editor.update(() => {
      const placeholder = $createImageNode({ src: '', isImageHidden: true })
      $getRoot().append(placeholder)
      const selection = $createNodeSelection()
      selection.add(placeholder.getKey())
      $setSelection(selection)
      key = placeholder.getKey()
    })
    return key
  }

  it('inserts the picked card and removes the placeholder (gif command)', async () => {
    const placeholderKey = insertPlaceholder()

    await tick()
    const picked = { src: 'https://example.com/picked.gif', fileName: 'picked.gif' }
    expect(editor.dispatchCommand(INSERT_FROM_GIF_COMMAND, picked)).toBe(true)
    await tick()

    editor.getEditorState().read(() => {
      const images = $getRoot().getChildren().filter($isImageNode)
      expect(images).toHaveLength(1)
      expect(images[0].getKey()).not.toBe(placeholderKey)
      expect(images[0].src).toBe('https://example.com/picked.gif')
      expect(unsafeCast<ImageNodeInstance>(images[0]).__isImageHidden).toBeFalsy()
    })
  })

  it('inserts the picked card and removes the placeholder (library command)', async () => {
    const placeholderKey = insertPlaceholder()
    await tick()

    const picked = { src: 'https://example.com/library.jpg', fileName: 'library.jpg' }
    expect(editor.dispatchCommand(INSERT_FROM_LIBRARY_COMMAND, picked)).toBe(true)
    await tick()

    editor.getEditorState().read(() => {
      const images = $getRoot().getChildren().filter($isImageNode)
      expect(images).toHaveLength(1)
      expect(images[0].getKey()).not.toBe(placeholderKey)
    })
  })

  it('returns false and leaves the tree untouched without a selection', () => {
    editor.update(() => {
      $setSelection(null)
      expect($insertFromSelectorDataset({ src: 'https://example.com/x.gif' })).toBe(false)
      expect($getRoot().getChildren()).toHaveLength(0)
    })
  })

  it('registers no commands when the image card is not registered', () => {
    const bare = createHeadlessEditor({
      nodes: [],
      onError: (error) => {
        throw error
      },
    })
    registerSelectorInsertCommands(bare)

    expect(bare.dispatchCommand(INSERT_FROM_GIF_COMMAND, { src: 'https://example.com/x.gif' })).toBe(false)
    expect(bare.dispatchCommand(INSERT_FROM_LIBRARY_COMMAND, { src: 'https://example.com/x.gif' })).toBe(false)
  })
})
