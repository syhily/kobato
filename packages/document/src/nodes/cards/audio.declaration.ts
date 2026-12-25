import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { audioTransientProps, BaseAudioNode } from '@kobato/document/nodes/base/nodes/audio/AudioNode'
import { checkedCardDeclaration, type CardDeclaration } from '@kobato/document/nodes/cards/card-declaration'
import z from 'zod'

const audioFenceDataSchema = z
  .object({
    src: verbatimStringSchema,
    caption: verbatimStringSchema,
  })
  .transform((data) => ({ src: data.src, title: data.caption }))

export const audioDeclaration = checkedCardDeclaration({
  nodeType: 'audio',
  baseNode: BaseAudioNode,
  transientProps: audioTransientProps,
  menu: [
    {
      label: 'Audio',
      labelKey: 'audio',
      desc: 'Upload and play an audio file',
      icon: 'audio',
      command: 'insert',
      insertParams: {
        triggerFileDialog: true,
      },
      matches: ['audio'],
      priority: 14,
      shortcut: '/audio',
    },
  ] as const,
  insert: { claimsMediaInsert: true },
  uploadType: 'audio',
  toolbarLabel: 'audio',
  markdown: {
    kind: 'fence',
    schema: audioFenceDataSchema,
    getData(node: InstanceType<typeof BaseAudioNode>) {
      return { src: node.src, caption: node.title }
    },
  },
} satisfies CardDeclaration<'audio', typeof BaseAudioNode, typeof audioTransientProps, readonly []>)
