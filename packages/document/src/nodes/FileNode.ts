import type { FileNodeDataset } from '@kobato/document/nodes/cards/card-commands'

import { assembleCardNodeOnce } from '@kobato/document/nodes/assemble-card-node'
import { fileDeclaration } from '@kobato/document/nodes/cards/file.declaration'
export { $isFileNode } from '@kobato/document/nodes/base/nodes/file/FileNode'
export type { SerializedFileNode } from '@kobato/document/nodes/base/nodes/file/FileNode'
export { INSERT_FILE_COMMAND } from '@kobato/document/nodes/cards/card-commands'
export type { FileNodeDataset } from '@kobato/document/nodes/cards/card-commands'

export const FileNode = assembleCardNodeOnce(fileDeclaration)
export type FileNodeInstance = InstanceType<typeof FileNode>
export const $createFileNode = (dataset: FileNodeDataset): FileNodeInstance => {
  return new FileNode(dataset)
}
