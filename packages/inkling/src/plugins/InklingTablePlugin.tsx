import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { TableNode } from '@lexical/table'
import { useEffect } from 'react'

import { registerTableBehaviour } from './behaviour/table'
export const InklingTablePlugin = () => {
  const [editor] = useLexicalComposerContext()
  useEffect(() => {
    if (!editor.hasNode(TableNode)) {
      return undefined
    }
    return registerTableBehaviour(editor)
  }, [editor])

  return null
}

export default InklingTablePlugin
