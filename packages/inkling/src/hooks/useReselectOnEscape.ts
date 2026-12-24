import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { type NodeKey } from 'lexical'
import { useCallback } from 'react'

import { useCardIsSelected } from '../context/CardSelectionStoreContext'
import { SELECT_CARD_COMMAND } from '../plugins/behaviour/commands'
export function useReselectOnEscape(nodeKey: NodeKey): () => void {
  const [editor] = useLexicalComposerContext()
  const isSelected = useCardIsSelected(nodeKey)
  return useCallback(() => {
    if (!isSelected) {
      editor.dispatchCommand(SELECT_CARD_COMMAND, { cardKey: nodeKey })
    }
  }, [editor, isSelected, nodeKey])
}
