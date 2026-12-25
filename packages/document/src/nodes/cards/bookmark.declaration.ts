import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import {
  BaseBookmarkNode,
  bookmarkNestedEditors,
  bookmarkTransientProps,
} from '@kobato/document/nodes/base/nodes/bookmark/BookmarkNode'
import { checkedCardDeclaration, type CardDeclaration } from '@kobato/document/nodes/cards/card-declaration'
import z from 'zod'

const bookmarkFenceDataSchema = z
  .object({
    url: verbatimStringSchema,
    title: verbatimStringSchema,
    description: verbatimStringSchema,
  })
  .transform((data) => ({
    url: data.url,
    metadata: { title: data.title, description: data.description },
  }))

export const bookmarkDeclaration = checkedCardDeclaration({
  nodeType: 'bookmark',
  baseNode: BaseBookmarkNode,
  nestedEditors: bookmarkNestedEditors,
  transientProps: bookmarkTransientProps,
  menu: [
    {
      label: 'Bookmark',
      labelKey: 'bookmark',
      desc: 'Embed a link as a visual bookmark',
      icon: 'bookmark',
      command: 'insert',
      matches: ['bookmark'],
      queryParams: ['url'],
      priority: 4,
      shortcut: '/bookmark [url]',
    },
  ] as const,
  insert: { requiresRangeSelection: true, insertCommandPriority: 'high' },
  toolbarLabel: 'bookmark',
  markdown: {
    kind: 'fence',
    schema: bookmarkFenceDataSchema,
    getData(node: InstanceType<typeof BaseBookmarkNode>) {
      return { url: node.url, title: node.title, description: node.description }
    },
  },
} satisfies CardDeclaration<
  'bookmark',
  typeof BaseBookmarkNode,
  typeof bookmarkTransientProps,
  typeof bookmarkNestedEditors
>)
