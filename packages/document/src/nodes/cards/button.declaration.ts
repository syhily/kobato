import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { BaseButtonNode } from '@kobato/document/nodes/base/nodes/button/ButtonNode'
import { checkedCardDeclaration, type CardDeclaration } from '@kobato/document/nodes/cards/card-declaration'
import z from 'zod'

const buttonFenceDataSchema = z.object({
  buttonUrl: verbatimStringSchema,
  buttonText: verbatimStringSchema,
})

export const buttonDeclaration = checkedCardDeclaration({
  nodeType: 'button',
  baseNode: BaseButtonNode,
  decorateTarget: {
    width: 'regular',
    wrapperStyle: 'wide',
  },
  menu: [
    {
      label: 'Button',
      labelKey: 'button',
      desc: 'Call-to-action button',
      icon: 'button',
      command: 'insert',
      insertParams: {},
      matches: ['button', 'btn'],
      priority: 16,
      shortcut: '/button',
    },
  ] as const,
  insert: { openInEditMode: true },
  toolbarLabel: 'button',
  markdown: {
    kind: 'fence',
    schema: buttonFenceDataSchema,
    getData(node: InstanceType<typeof BaseButtonNode>) {
      return { buttonUrl: node.buttonUrl, buttonText: node.buttonText }
    },
  },
} satisfies CardDeclaration<'button', typeof BaseButtonNode, readonly [], readonly []>)
