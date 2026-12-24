import type { LexicalEditor } from 'lexical'

import { COMMAND_PRIORITY_LOW, KEY_DOWN_COMMAND } from 'lexical'

import type { KeyboardNavigationDeps } from './types'

import { shouldIgnoreEvent } from '../../../utils/should-ignore-event'

export function registerKeyDownPassthrough(editor: LexicalEditor, _deps: KeyboardNavigationDeps): () => void {
  return editor.registerCommand(
    KEY_DOWN_COMMAND,
    (event) => {
      if (shouldIgnoreEvent(event)) {
        return true
      }

      return false
    },
    COMMAND_PRIORITY_LOW,
  )
}
