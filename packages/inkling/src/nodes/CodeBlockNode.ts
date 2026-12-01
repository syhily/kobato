import type { CodeBlockNodeDataset } from '@kobato/inkling/nodes/cards/card-commands'

import { assembleCardNodeOnce } from '@kobato/inkling/nodes/assemble-card-node'
import { codeBlockDeclaration } from '@kobato/inkling/nodes/cards/codeblock.declaration'
export { $isCodeBlockNode } from '@kobato/inkling/nodes/base/nodes/codeblock/CodeBlockNode'
export type { SerializedCodeBlockNode } from '@kobato/inkling/nodes/base/nodes/codeblock/CodeBlockNode'
export { INSERT_CODE_BLOCK_COMMAND } from '@kobato/inkling/nodes/cards/card-commands'
export type { CodeBlockNodeDataset } from '@kobato/inkling/nodes/cards/card-commands'

export const CodeBlockNode = assembleCardNodeOnce(codeBlockDeclaration)
export type CodeBlockNodeInstance = InstanceType<typeof CodeBlockNode>
export function $createCodeBlockNode(dataset: CodeBlockNodeDataset): CodeBlockNodeInstance {
  return new CodeBlockNode(dataset)
}
