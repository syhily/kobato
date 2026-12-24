import type { CodeBlockNodeDataset } from './cards/card-commands'

import { assembleCardNodeOnce } from './assemble-card-node'
import { codeBlockDeclaration } from './cards/codeblock.declaration'
export { $isCodeBlockNode } from './base/nodes/codeblock/CodeBlockNode'
export type { SerializedCodeBlockNode } from './base/nodes/codeblock/CodeBlockNode'
export { INSERT_CODE_BLOCK_COMMAND } from './cards/card-commands'
export type { CodeBlockNodeDataset } from './cards/card-commands'

export const CodeBlockNode = assembleCardNodeOnce(codeBlockDeclaration)
export type CodeBlockNodeInstance = InstanceType<typeof CodeBlockNode>
export function $createCodeBlockNode(dataset: CodeBlockNodeDataset): CodeBlockNodeInstance {
  return new CodeBlockNode(dataset)
}
