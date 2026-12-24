import type { NodeKey } from 'lexical'

import type { ImageNodeDataset } from './cards/card-commands'

import { assembleCardNodeOnce } from './assemble-card-node'
import { imageDeclaration } from './cards/image.declaration'
export { $isImageNode } from './base/nodes/image/ImageNode'
export type { SerializedImageNode } from './base/nodes/image/ImageNode'
export { INSERT_IMAGE_COMMAND } from './cards/card-commands'
export type { ImageNodeDataset } from './cards/card-commands'

export const ImageNode = assembleCardNodeOnce(imageDeclaration)
export type ImageNodeInstance = InstanceType<typeof ImageNode>
export const $createImageNode = (dataset: ImageNodeDataset = {}, key?: NodeKey): ImageNodeInstance => {
  return new ImageNode(dataset, key)
}
