import type { ToggleNodeInstance } from '@kobato/document/nodes/ToggleNode'
import type { EditorState, LexicalEditor } from 'lexical'

import { CardActionToolbar } from '@kobato/inkling/components/ui/CardActionToolbar'
import { ToggleCard } from '@kobato/inkling/components/ui/cards/ToggleCard'
import { useCardIsEditing } from '@kobato/inkling/context/CardSelectionStoreContext'
import { useEffect } from 'react'
export function ToggleNodeComponent({
  nodeKey,
  headingEditor,
  headingEditorInitialState,
  contentEditor,
  contentEditorInitialState,
}: {
  nodeKey: string
  headingEditor: LexicalEditor
  headingEditorInitialState?: EditorState
  contentEditor: LexicalEditor
  contentEditorInitialState?: EditorState
}) {
  const isEditing = useCardIsEditing(nodeKey)

  useEffect(() => {
    headingEditor.setEditable(isEditing)
    contentEditor.setEditable(isEditing)
  }, [isEditing, headingEditor, contentEditor])

  return (
    <>
      <ToggleCard
        contentEditor={contentEditor}
        contentEditorInitialState={contentEditorInitialState}
        headingEditor={headingEditor}
        headingEditorInitialState={headingEditorInitialState}
        isEditing={isEditing}
      />

      <CardActionToolbar nodeKey={nodeKey} />
    </>
  )
}

export function renderToggleCard(node: ToggleNodeInstance) {
  if (!node.__titleEditor || !node.__contentEditor) {
    return null
  }

  return (
    <ToggleNodeComponent
      contentEditor={node.__contentEditor}
      contentEditorInitialState={node.__contentEditorInitialState}
      headingEditor={node.__titleEditor}
      headingEditorInitialState={node.__titleEditorInitialState}
      nodeKey={node.getKey()}
    />
  )
}
