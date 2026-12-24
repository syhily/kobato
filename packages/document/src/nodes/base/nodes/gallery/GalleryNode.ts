import type { EditorState, LexicalEditor } from 'lexical'

import type { GalleryImage } from '../../../../types/gallery'
import type { DecoratorNodeProperty, NestedEditorSpec, TransientPropSpec } from '../../card-specs'

import { pick } from '../../../../utils/objects'
import { transientTriggerFileDialogProp } from '../../card-specs'
import {
  generateDecoratorNode,
  type DecoratorNodeData,
  type DecoratorNodeValueMap,
  type SerializedGeneratedDecoratorNode,
} from '../../generate-decorator-node'
import { captionEditorSpecBase } from '../caption-editor-spec'
import { parseGalleryNode } from './gallery-parser'
import { renderGalleryNode } from './gallery-renderer'
import { MAX_IMAGES, MAX_PER_ROW } from './gallery-rows'

export const galleryNestedEditors = [
  { ...captionEditorSpecBase, nullable: true },
] as const satisfies readonly NestedEditorSpec[]

export const galleryTransientProps = [transientTriggerFileDialogProp] as const satisfies readonly TransientPropSpec[]

const galleryProperties = [
  {
    name: 'images',
    get default(): GalleryImage[] {
      return []
    },
  },
  { name: 'caption', default: '', wordCount: true },
] as const satisfies readonly DecoratorNodeProperty[]

export type GalleryData = DecoratorNodeData<typeof galleryProperties>

export type SerializedGalleryNode = SerializedGeneratedDecoratorNode<DecoratorNodeValueMap<typeof galleryProperties>>

export { MAX_IMAGES, MAX_PER_ROW }

export const ALLOWED_IMAGE_PROPS = [
  'row',
  'src',
  'width',
  'height',
  'alt',
  'caption',
  'fileName',
] as const satisfies readonly (keyof GalleryImage)[]

export function recalculateImageRows(images: GalleryImage[]) {
  images.forEach((image: GalleryImage, idx: number) => {
    image.row = Math.ceil((idx + 1) / MAX_PER_ROW) - 1
  })
}

export class BaseGalleryNode extends generateDecoratorNode({
  nodeType: 'gallery',
  properties: galleryProperties,
  defaultRenderFn: renderGalleryNode,
  hasEditMode: false,
}) {
  declare __triggerFileDialog: boolean
  declare triggerFileDialog: boolean
  declare __captionEditor: LexicalEditor | null
  declare __captionEditorInitialState: EditorState | undefined

  static get urlTransformMap() {
    return {
      caption: 'html',
      images: {
        src: 'url',
        caption: 'html',
      },
    }
  }

  static importDOM() {
    return parseGalleryNode(this)
  }

  setImages(images: GalleryImage[]) {
    const datasetImages = images.slice(0, MAX_IMAGES).map((image) => pick(image, ALLOWED_IMAGE_PROPS))

    recalculateImageRows(datasetImages)
    this.images = datasetImages
  }

  addImages(images: GalleryImage[]) {
    const datasetImages = [...this.images, ...images]
      .slice(0, MAX_IMAGES)
      .map((image) => pick(image, ALLOWED_IMAGE_PROPS))

    recalculateImageRows(datasetImages)
    this.images = datasetImages
  }
}

export const $createBaseGalleryNode = (dataset?: GalleryData) => {
  return new BaseGalleryNode(dataset)
}

export function $isGalleryNode(node: unknown): node is BaseGalleryNode {
  return node instanceof BaseGalleryNode
}
