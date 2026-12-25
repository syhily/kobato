import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { BaseFileNode, fileTransientProps } from '@kobato/document/nodes/base/nodes/file/FileNode'
import { checkedCardDeclaration, type CardDeclaration } from '@kobato/document/nodes/cards/card-declaration'
import z from 'zod'

const fileFenceDataSchema = z.object({
  src: verbatimStringSchema,
  fileName: verbatimStringSchema,
  fileCaption: verbatimStringSchema,
})

export const fileDeclaration = checkedCardDeclaration({
  nodeType: 'file',
  baseNode: BaseFileNode,
  transientProps: fileTransientProps,
  menu: [
    {
      label: 'File',
      labelKey: 'file',
      desc: 'Upload a downloadable file',
      icon: 'file',
      command: 'insert',
      insertParams: {
        triggerFileDialog: true,
      },
      matches: ['file'],
      priority: 15,
      shortcut: '/file',
    },
  ] as const,
  insert: {},
  uploadType: 'file',
  toolbarLabel: 'file-upload',
  markdown: {
    kind: 'fence',
    schema: fileFenceDataSchema,
    getData(node: InstanceType<typeof BaseFileNode>) {
      return { src: node.src, fileName: node.fileName, fileCaption: node.fileCaption }
    },
  },
} satisfies CardDeclaration<'file', typeof BaseFileNode, typeof fileTransientProps, readonly []>)
