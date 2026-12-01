import type { ImageNodeDataset } from '@kobato/document/nodes/cards/card-commands'
import type { NodeKey } from 'lexical'

import { assembleCardNodeOnce } from '@kobato/document/nodes/assemble-card-node'
import { imageDeclaration } from '@kobato/document/nodes/cards/image.declaration'
export { $isImageNode } from '@kobato/document/nodes/base/nodes/image/ImageNode'
export type { SerializedImageNode } from '@kobato/document/nodes/base/nodes/image/ImageNode'
export { INSERT_IMAGE_COMMAND } from '@kobato/document/nodes/cards/card-commands'
export type { ImageNodeDataset } from '@kobato/document/nodes/cards/card-commands'

export const ImageNode = assembleCardNodeOnce(imageDeclaration)
export type ImageNodeInstance = InstanceType<typeof ImageNode>
export const $createImageNode = (dataset: ImageNodeDataset = {}, key?: NodeKey): ImageNodeInstance => {
  return new ImageNode(dataset, key)
}
