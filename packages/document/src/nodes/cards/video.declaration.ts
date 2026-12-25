import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import {
  BaseVideoNode,
  videoNestedEditors,
  videoTransientProps,
} from '@kobato/document/nodes/base/nodes/video/VideoNode'
import { decorateCardWidth } from '@kobato/document/nodes/base/utils/card-widths'
import { checkedCardDeclaration, type CardDeclaration } from '@kobato/document/nodes/cards/card-declaration'
import z from 'zod'

const videoFenceDataSchema = z.object({
  src: verbatimStringSchema,
  caption: verbatimStringSchema,
  thumbnailSrc: verbatimStringSchema,
})

export const videoDeclaration = checkedCardDeclaration({
  nodeType: 'video',
  baseNode: BaseVideoNode,
  nestedEditors: videoNestedEditors,
  transientProps: videoTransientProps,
  decorateTarget: {
    width: decorateCardWidth,
  },
  menu: [
    {
      label: 'Video',
      labelKey: 'video',
      desc: 'Upload and play a video file',
      icon: 'video',
      command: 'insert',
      insertParams: {
        triggerFileDialog: true,
      },
      matches: ['video'],
      priority: 13,
      shortcut: '/video',
    },
  ] as const,
  insert: { claimsMediaInsert: true },
  uploadType: 'video',
  toolbarLabel: 'video',
  markdown: {
    kind: 'fence',
    schema: videoFenceDataSchema,
    getData(node: InstanceType<typeof BaseVideoNode>) {
      return { src: node.src, caption: node.caption, thumbnailSrc: node.thumbnailSrc }
    },
  },
} satisfies CardDeclaration<'video', typeof BaseVideoNode, typeof videoTransientProps, typeof videoNestedEditors>)
