import type { KeyboardNavigationDeps } from '@kobato/inkling/plugins/behaviour/keyboard-navigation/types'
import type { LexicalEditor } from 'lexical'

import { getParentEditor } from '@kobato/document/utils/lexical-internals'
import { focusEditorRoot } from '@kobato/inkling/plugins/behaviour/card-adjacency'
import { SELECT_CARD_COMMAND } from '@kobato/inkling/plugins/behaviour/commands'
import { COMMAND_PRIORITY_LOW, KEY_ESCAPE_COMMAND } from 'lexical'

export function registerEscapeCommand(editor: LexicalEditor, deps: KeyboardNavigationDeps): () => void {
  const { store } = deps

  return editor.registerCommand(
    KEY_ESCAPE_COMMAND,
    () => {
      const { selectedCardKey, isEditingCard } = store.getState()
      const parentEditor = getParentEditor(editor)
      let handled = false

      if (selectedCardKey && isEditingCard) {
        ;(parentEditor || editor).dispatchCommand(SELECT_CARD_COMMAND, {
          cardKey: selectedCardKey,
        })
        handled = true
      }

      if (parentEditor) {
        focusEditorRoot(parentEditor)
        handled = true
      }

      return handled
    },
    COMMAND_PRIORITY_LOW,
  )
}
