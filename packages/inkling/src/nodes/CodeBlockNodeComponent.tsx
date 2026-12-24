import type { CodeBlockNodeInstance } from '@kobato/document/nodes/CodeBlockNode'

import { $isCodeBlockNode } from '@kobato/document/nodes/CodeBlockNode'
import { type EditorState, type LexicalEditor, type NodeKey } from 'lexical'
import { useContext } from 'react'

import { CardActionToolbar } from '../components/ui/CardActionToolbar'
import { CodeBlockCard } from '../components/ui/cards/CodeBlockCard'
import { useCardIsEditing, useCardIsSelected } from '../context/CardSelectionStoreContext'
import InklingUiPrefsContext from '../context/InklingUiPrefsContext'
import { useCardChrome } from '../hooks/useCardChrome'
import { useReselectOnEscape } from '../hooks/useReselectOnEscape'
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
