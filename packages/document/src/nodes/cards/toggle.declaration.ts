import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { BaseToggleNode, toggleNestedEditors } from '@kobato/document/nodes/base/nodes/toggle/ToggleNode'
import { checkedCardDeclaration, type CardDeclaration } from '@kobato/document/nodes/cards/card-declaration'
import z from 'zod'

const toggleFenceDataSchema = z.object({
  heading: verbatimStringSchema,
  content: verbatimStringSchema,
})

export const toggleDeclaration = checkedCardDeclaration({
  nodeType: 'toggle',
  baseNode: BaseToggleNode,
  nestedEditors: toggleNestedEditors,
  decorateTarget: {
    width: 'regular',
  },
  menu: [
    {
      label: 'Toggle',
      labelKey: 'toggle',
      desc: 'Collapsible content block',
      icon: 'toggle',
      command: 'insert',
      insertParams: {},
      matches: ['toggle', 'collapsible', 'accordion'],
      priority: 16,
      shortcut: '/toggle',
    },
  ] as const,
  insert: { openInEditMode: true },
  toolbarLabel: 'toggle',
  markdown: {
    kind: 'fence',
    schema: toggleFenceDataSchema,
    getData(node: InstanceType<typeof BaseToggleNode>) {
      return { heading: node.heading, content: node.content }
    },
  },
} satisfies CardDeclaration<'toggle', typeof BaseToggleNode, readonly [], typeof toggleNestedEditors>)
