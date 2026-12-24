import type { LexicalEditor } from 'lexical'

import { $fireFenceKeyboardShortcut } from '@kobato/document/markdown/card-shortcuts'
import { $isInklingCard } from '@kobato/document/nodes/base/InklingDecoratorNode'
import { $createParagraphNode, $getNodeByKey, COMMAND_PRIORITY_LOW, KEY_ENTER_COMMAND } from 'lexical'

import type { KeyboardNavigationDeps } from './types'

import { $removeOrReplaceNodeWithParagraph, $selectCard, editorOwnsFocus } from '../card-adjacency'
import { getEventProvenance } from '../nested-editor-protocol'

export function registerEnterCommand(editor: LexicalEditor, deps: KeyboardNavigationDeps): () => void {
  const { store, isNested } = deps

  return editor.registerCommand(
    KEY_ENTER_COMMAND,
    (event) => {
      const { selectedCardKey, isEditingCard } = store.getState()

      if (selectedCardKey && event && (event.metaKey || event.ctrlKey)) {
        const cardNode = $getNodeByKey(selectedCardKey)

        if ($isInklingCard(cardNode) && cardNode.hasEditMode()) {
          event.preventDefault()

          if (isEditingCard) {
            if (cardNode.isEmpty?.()) {
              $removeOrReplaceNodeWithParagraph(editor, cardNode, { focus: 'root-first' })
            } else {
              $selectCard(editor, selectedCardKey)
            }

            store.setState({ isEditingCard: false })
          } else {
            store.setState({ isEditingCard: true })
          }

          return true
        }
      }

      if (event && getEventProvenance(event) !== 'nested-editor' && !editorOwnsFocus(editor)) {
        return true
      }

      if (!isNested && selectedCardKey) {
        const cardNode = $getNodeByKey(selectedCardKey)
        if ($isInklingCard(cardNode)) {
          event?.preventDefault()
          const paragraphNode = $createParagraphNode()
          cardNode.insertAfter(paragraphNode)
          paragraphNode.select()
          return true
        }
      }

      if (!isNested && event && $fireFenceKeyboardShortcut(event)) {
        return true
      }

      return false
    },
    COMMAND_PRIORITY_LOW,
  )
}
