import { INSERT_SNIPPET_COMMAND } from '@kobato/document/nodes/cards/card-commands'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { COMMAND_PRIORITY_LOW } from 'lexical'
import { useEffect } from 'react'

import { $insertSnippet } from './behaviour/snippet-insertion'
export const InklingSnippetPlugin = () => {
  const [editor] = useLexicalComposerContext()

  useEffect(() => {
    return editor.registerCommand(
      INSERT_SNIPPET_COMMAND,
      (dataset) => $insertSnippet(editor, dataset),
      COMMAND_PRIORITY_LOW,
    )
  }, [editor])

  return null
}

export default InklingSnippetPlugin
