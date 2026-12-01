import type { ImageNodeDataset } from '@kobato/inkling/nodes/cards/card-commands'
import type { NodeKey } from 'lexical'

import { assembleCardNodeOnce } from '@kobato/inkling/nodes/assemble-card-node'
import { imageDeclaration } from '@kobato/inkling/nodes/cards/image.declaration'
export { $isImageNode } from '@kobato/inkling/nodes/base/nodes/image/ImageNode'
export type { SerializedImageNode } from '@kobato/inkling/nodes/base/nodes/image/ImageNode'
export { INSERT_IMAGE_COMMAND } from '@kobato/inkling/nodes/cards/card-commands'
export type { ImageNodeDataset } from '@kobato/inkling/nodes/cards/card-commands'

export const ImageNode = assembleCardNodeOnce(imageDeclaration)
export type ImageNodeInstance = InstanceType<typeof ImageNode>
export const $createImageNode = (dataset: ImageNodeDataset = {}, key?: NodeKey): ImageNodeInstance => {
  return new ImageNode(dataset, key)
}
