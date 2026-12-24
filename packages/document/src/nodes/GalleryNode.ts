import type { GalleryNodeDataset } from './cards/card-commands'

import { assembleCardNodeOnce } from './assemble-card-node'
import { galleryDeclaration } from './cards/gallery.declaration'
export {
  ALLOWED_IMAGE_PROPS,
  $isGalleryNode,
  MAX_IMAGES,
  MAX_PER_ROW,
  recalculateImageRows,
} from './base/nodes/gallery/GalleryNode'
export type { SerializedGalleryNode } from './base/nodes/gallery/GalleryNode'
export { INSERT_GALLERY_COMMAND } from './cards/card-commands'
export type { GalleryNodeDataset } from './cards/card-commands'

export const GalleryNode = assembleCardNodeOnce(galleryDeclaration)
export type GalleryNodeInstance = InstanceType<typeof GalleryNode>
export const $createGalleryNode = (dataset: GalleryNodeDataset): GalleryNodeInstance => {
  return new GalleryNode(dataset)
}
