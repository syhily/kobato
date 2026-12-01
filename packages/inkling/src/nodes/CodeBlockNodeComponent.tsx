import type { CodeBlockNodeInstance } from '@kobato/document/nodes/CodeBlockNode'

import { $isCodeBlockNode } from '@kobato/document/nodes/CodeBlockNode'
import { CardActionToolbar } from '@kobato/inkling/components/ui/CardActionToolbar'
import { CodeBlockCard } from '@kobato/inkling/components/ui/cards/CodeBlockCard'
import { useCardIsEditing, useCardIsSelected } from '@kobato/inkling/context/CardSelectionStoreContext'
import InklingUiPrefsContext from '@kobato/inkling/context/InklingUiPrefsContext'
import { useCardChrome } from '@kobato/inkling/hooks/useCardChrome'
import { useReselectOnEscape } from '@kobato/inkling/hooks/useReselectOnEscape'
import { type EditorState, type LexicalEditor, type NodeKey } from 'lexical'
import { useContext } from 'react'
export interface CodeBlockNodeComponentProps {
  nodeKey: NodeKey
  code?: string
  language?: string
  captionEditor?: LexicalEditor | null
  captionEditorInitialState?: EditorState | undefined
}

export function CodeBlockNodeComponent({
  nodeKey,
  code,
  language,
  captionEditor,
  captionEditorInitialState,
}: CodeBlockNodeComponentProps) {
  const { setField } = useCardChrome(nodeKey, $isCodeBlockNode)
  const { darkMode } = useContext(InklingUiPrefsContext)
  const isSelected = useCardIsSelected(nodeKey)
  const isEditing = useCardIsEditing(nodeKey)
  const exitEditMode = useReselectOnEscape(nodeKey)

  const updateCode = setField('code')

  const updateLanguage = setField('language')

  return (
    <>
      <CodeBlockCard
        captionEditor={captionEditor ?? null}
        captionEditorInitialState={captionEditorInitialState}
        code={code}
        darkMode={darkMode}
        isEditing={isEditing}
        isSelected={isSelected}
        language={language}
        updateCode={updateCode}
        updateLanguage={updateLanguage}
        onEscape={exitEditMode}
      />
      <CardActionToolbar editDataTestId="edit-code-block-card" nodeKey={nodeKey} />
    </>
  )
}

export function renderCodeBlockCard(node: CodeBlockNodeInstance) {
  return (
    <CodeBlockNodeComponent
      captionEditor={node.__captionEditor}
      captionEditorInitialState={node.__captionEditorInitialState}
      code={node.code}
      language={node.language}
      nodeKey={node.getKey()}
    />
  )
}
