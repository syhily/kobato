import type { FileNodeDataset } from './cards/card-commands'

import { assembleCardNodeOnce } from './assemble-card-node'
import { fileDeclaration } from './cards/file.declaration'
export { $isFileNode } from './base/nodes/file/FileNode'
export type { SerializedFileNode } from './base/nodes/file/FileNode'
export { INSERT_FILE_COMMAND } from './cards/card-commands'
export type { FileNodeDataset } from './cards/card-commands'

export const FileNode = assembleCardNodeOnce(fileDeclaration)
export type FileNodeInstance = InstanceType<typeof FileNode>
export const $createFileNode = (dataset: FileNodeDataset): FileNodeInstance => {
  return new FileNode(dataset)
}
