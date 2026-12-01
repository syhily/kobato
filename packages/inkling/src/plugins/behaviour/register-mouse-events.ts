import type { LexicalEditor } from 'lexical'
import type { RefObject } from 'react'

import { $isInklingCard } from '@kobato/document/nodes/base/InklingDecoratorNode'
import { DESELECT_CARD_COMMAND } from '@kobato/inkling/plugins/behaviour/commands'
import { $getSelection, $isNodeSelection } from 'lexical'

interface MouseEventsDeps {
  containerElem: RefObject<HTMLElement | null>
  isNested?: boolean
}

export function registerMouseEvents(editor: LexicalEditor, deps: MouseEventsDeps) {
  const { containerElem, isNested } = deps

  const onMousedown = (event: MouseEvent) => {
    if (!event.target || !(event.target instanceof Node) || !document.body.contains(event.target)) {
      return
    }

    if (containerElem.current && !containerElem.current.contains(event.target)) {
      editor.getEditorState().read(() => {
        const selection = $getSelection()
        if ($isNodeSelection(selection)) {
          const selectedNode = selection.getNodes()[0]
          if ($isInklingCard(selectedNode)) {
            editor.dispatchCommand(DESELECT_CARD_COMMAND, { cardKey: selectedNode.getKey() })
          }
        }
      })
    }
  }

  if (!isNested) {
    window.addEventListener('mousedown', onMousedown)
  }

  return () => {
    window.removeEventListener('mousedown', onMousedown)
  }
}
