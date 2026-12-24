import {
  createEditor,
  type EditorState,
  type Klass,
  type LexicalEditor,
  type LexicalNode,
  type LexicalNodeReplacement,
} from 'lexical'

import generateEditorState from '../utils/generate-editor-state'
import { MINIMAL_DOCUMENT_LEGACY_PAYLOAD } from '../utils/initial-document'
import MINIMAL_NODES from './MinimalNodes'

const BLANK_EDITOR_STATE = JSON.stringify(MINIMAL_DOCUMENT_LEGACY_PAYLOAD)

export interface SetupNestedEditorOptions {
  editor?: LexicalEditor
  initialEditorState?: string
  nodes?: ReadonlyArray<Klass<LexicalNode> | LexicalNodeReplacement>
}

export function setupNestedEditor({
  editor,
  initialEditorState = BLANK_EDITOR_STATE,
  nodes = MINIMAL_NODES,
}: SetupNestedEditorOptions = {}): LexicalEditor {
  if (editor) {
    return editor
  }

  const createdEditor = createEditor({ namespace: 'InklingNestedEditor', nodes })
  const editorState = createdEditor.parseEditorState(initialEditorState)
  createdEditor.setEditorState(editorState, { tag: 'history-merge' })
  return createdEditor
}

export function populateNestedEditor(nestedEditor: LexicalEditor, html: string): EditorState | undefined {
  if (!html) {
    return undefined
  }

  const editorState: EditorState = generateEditorState({
    editor: nestedEditor,
    initialHtml: html,
  })

  nestedEditor.setEditorState(editorState, { tag: 'history-merge' })
  return editorState
}
