import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useCallback, useState } from 'react'

import { useInklingSnippetSettings } from '../../context/InklingHostIntegrationContext'
import { focusEditorRoot } from '../../plugins/behaviour/card-adjacency'
import { createSnippetFromSource } from '../../plugins/behaviour/snippet-creation'
import { SnippetInput } from './SnippetInput'
export interface SnippetActionToolbarProps {
  onClose?: () => void
}

export function SnippetActionToolbar({ onClose }: SnippetActionToolbarProps) {
  const [editor] = useLexicalComposerContext()
  const { snippets, createSnippet } = useInklingSnippetSettings()
  const [name, setName] = useState('')

  const handleClose = useCallback(() => {
    onClose?.()
    focusEditorRoot(editor)
  }, [editor, onClose])

  const handleSnippetCreation = useCallback(
    (snippetName: string) => {
      if (createSnippetFromSource(editor, { kind: 'selection' }, snippetName, createSnippet)) {
        handleClose()
      }
    },
    [createSnippet, editor, handleClose],
  )

  return (
    <SnippetInput
      snippets={snippets ?? []}
      value={name}
      onChange={(event) => setName(event.target.value)}
      onClose={handleClose}
      onCreateSnippet={() => handleSnippetCreation(name)}
      onUpdateSnippet={(snippetName) => handleSnippetCreation(snippetName)}
    />
  )
}
