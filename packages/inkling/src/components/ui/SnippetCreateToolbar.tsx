import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useCallback, useState } from 'react'

import { useInklingSnippetSettings } from '../../context/InklingHostIntegrationContext'
import { focusEditorRoot } from '../../plugins/behaviour/card-adjacency'
import { createSnippetFromSource } from '../../plugins/behaviour/snippet-creation'
import { SnippetInput } from './SnippetInput'
export interface SnippetCreateToolbarProps {
  nodeKey: string
  onClose: () => void
}

export function SnippetCreateToolbar({ nodeKey, onClose }: SnippetCreateToolbarProps) {
  const [editor] = useLexicalComposerContext()
  const { createSnippet } = useInklingSnippetSettings()
  const [name, setName] = useState('')

  const handleClose = useCallback(() => {
    onClose()
    focusEditorRoot(editor)
  }, [editor, onClose])

  const handleCreateSnippet = useCallback(() => {
    if (createSnippetFromSource(editor, { kind: 'card', nodeKey }, name, createSnippet)) {
      handleClose()
    }
  }, [createSnippet, editor, name, nodeKey, handleClose])

  return (
    <SnippetInput
      snippets={[]}
      value={name}
      onChange={(event) => setName(event.target.value)}
      onClose={handleClose}
      onCreateSnippet={handleCreateSnippet}
    />
  )
}
