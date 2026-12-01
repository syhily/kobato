import type { ImageNodeDataset } from '@kobato/document/nodes/ImageNode'
import type { LexicalEditor } from 'lexical'

import { $isImageNode } from '@kobato/document/nodes/base/nodes/image/ImageNode'
import { getRegisteredNodeMap } from '@kobato/document/utils/lexical-internals'
import { INSERT_CARD_COMMAND } from '@kobato/inkling/plugins/behaviour/commands'
import { $getEditor, $getSelection, COMMAND_PRIORITY_LOW, createCommand, mergeRegister } from 'lexical'

export const INSERT_FROM_GIF_COMMAND = createCommand<ImageNodeDataset>()
export const INSERT_FROM_LIBRARY_COMMAND = createCommand<ImageNodeDataset>()
export function $insertFromSelectorDataset(dataset: ImageNodeDataset): boolean {
  const ImageNodeClass = getRegisteredNodeMap($getEditor()).get('image')?.klass
  if (!ImageNodeClass) {
    return false
  }

  const imageNode = new ImageNodeClass(dataset)
  if (!$isImageNode(imageNode)) {
    return false
  }
  const selection = $getSelection()
  if (!selection) {
    return false
  }
  const selectedNode = selection.getNodes()[0]
  if (!selectedNode) {
    return false
  }
  $getEditor().dispatchCommand(INSERT_CARD_COMMAND, { cardNode: imageNode })
  selectedNode.remove()

  return true
}

export function registerSelectorInsertCommands(editor: LexicalEditor): () => void {
  if (!getRegisteredNodeMap(editor).has('image')) {
    return () => undefined
  }
  return mergeRegister(
    editor.registerCommand(
      INSERT_FROM_GIF_COMMAND,
      (dataset) => $insertFromSelectorDataset(dataset),
      COMMAND_PRIORITY_LOW,
    ),
    editor.registerCommand(
      INSERT_FROM_LIBRARY_COMMAND,
      (dataset) => $insertFromSelectorDataset(dataset),
      COMMAND_PRIORITY_LOW,
    ),
  )
}
