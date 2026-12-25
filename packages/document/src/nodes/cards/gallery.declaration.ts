import { optionalVerbatimStringSchema, verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import {
  BaseGalleryNode,
  galleryNestedEditors,
  galleryTransientProps,
} from '@kobato/document/nodes/base/nodes/gallery/GalleryNode'
import { checkedCardDeclaration, type CardDeclaration } from '@kobato/document/nodes/cards/card-declaration'
import z from 'zod'

const galleryImageSchema = z.object({
  src: optionalVerbatimStringSchema,
  fileName: optionalVerbatimStringSchema,
  row: z.number().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  alt: optionalVerbatimStringSchema,
  title: optionalVerbatimStringSchema,
  href: optionalVerbatimStringSchema,
  caption: optionalVerbatimStringSchema,
  previewSrc: optionalVerbatimStringSchema,
})

const galleryFenceDataSchema = z.object({
  images: z.array(galleryImageSchema),
  caption: verbatimStringSchema,
})

export const galleryDeclaration = checkedCardDeclaration({
  nodeType: 'gallery',
  baseNode: BaseGalleryNode,
  nestedEditors: galleryNestedEditors,
  transientProps: galleryTransientProps,
  decorateTarget: {
    width: 'wide',
  },
  menu: [
    {
      label: 'Gallery',
      labelKey: 'gallery',
      desc: 'Create an image gallery',
      icon: 'gallery',
      command: 'insert',
      insertParams: {
        triggerFileDialog: true,
      },
      matches: ['gallery'],
      priority: 5,
      shortcut: '/gallery',
    },
  ] as const,
  insert: {},
  toolbarLabel: 'gallery',
  markdown: {
    kind: 'fence',
    schema: galleryFenceDataSchema,
    getData(node: InstanceType<typeof BaseGalleryNode>) {
      return {
        images: node.images.flatMap((image) => (typeof image.src === 'string' ? [{ src: image.src }] : [])),
        caption: node.caption,
      }
    },
  },
} satisfies CardDeclaration<
  'gallery',
  typeof BaseGalleryNode,
  typeof galleryTransientProps,
  typeof galleryNestedEditors
>)
