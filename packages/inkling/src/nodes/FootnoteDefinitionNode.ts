import type { FootnoteDefinitionData } from '@kobato/inkling/nodes/base/nodes/footnotedefinition/FootnoteDefinitionNode'
import type { EditorState, LexicalEditor } from 'lexical'

import { assembleCardNodeOnce } from '@kobato/inkling/nodes/assemble-card-node'
import { footnoteDefinitionDeclaration } from '@kobato/inkling/nodes/cards/footnotedefinition.declaration'

export { $isFootnoteDefinitionNode } from '@kobato/inkling/nodes/base/nodes/footnotedefinition/FootnoteDefinitionNode'
export type { FootnoteDefinitionData } from '@kobato/inkling/nodes/base/nodes/footnotedefinition/FootnoteDefinitionNode'

export type FootnoteDefinitionNodeDataset = FootnoteDefinitionData & {
  contentEditor?: LexicalEditor
  contentEditorInitialState?: EditorState
}

export const FootnoteDefinitionNode = assembleCardNodeOnce(footnoteDefinitionDeclaration)
export type FootnoteDefinitionNodeInstance = InstanceType<typeof FootnoteDefinitionNode>
export const $createFootnoteDefinitionNode = (
  dataset?: FootnoteDefinitionNodeDataset,
): FootnoteDefinitionNodeInstance => {
  return new FootnoteDefinitionNode(dataset)
}
