import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { BaseCalloutNode, calloutNestedEditors } from '@kobato/document/nodes/base/nodes/callout/CalloutNode'
import { checkedCardDeclaration, type CardDeclaration } from '@kobato/document/nodes/cards/card-declaration'
import z from 'zod'

const calloutFenceDataSchema = z
  .object({
    text: verbatimStringSchema,
    backgroundColor: verbatimStringSchema,
  })
  .transform((data) => ({ calloutText: data.text, backgroundColor: data.backgroundColor }))

export const calloutDeclaration = checkedCardDeclaration({
  nodeType: 'callout',
  baseNode: BaseCalloutNode,
  nestedEditors: calloutNestedEditors,
  menu: [
    {
      label: 'Callout',
      labelKey: 'callout',
      desc: 'Info boxes that stand out',
      icon: 'callout',
      command: 'insert',
      matches: ['callout'],
      priority: 9,
      shortcut: '/callout',
    },
  ] as const,
  insert: { openInEditMode: true },
  toolbarLabel: 'callout',
  markdown: {
    kind: 'fence',
    schema: calloutFenceDataSchema,
    getData(node: InstanceType<typeof BaseCalloutNode>) {
      return { text: node.calloutText, backgroundColor: node.backgroundColor }
    },
  },
} satisfies CardDeclaration<'callout', typeof BaseCalloutNode, readonly [], typeof calloutNestedEditors>)
