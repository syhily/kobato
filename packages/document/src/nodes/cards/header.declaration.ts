import {
  BaseHeaderNode,
  headerCardWidth,
  headerNestedEditors,
} from '@kobato/document/nodes/base/nodes/header/HeaderNode'
import { checkedCardDeclaration, type CardDeclaration } from '@kobato/document/nodes/cards/card-declaration'

export const headerDeclaration = checkedCardDeclaration({
  nodeType: 'header',
  baseNode: BaseHeaderNode,
  nestedEditors: headerNestedEditors,
  decorateTarget: {
    width: headerCardWidth,
  },
  insert: { openInEditMode: true },
  menu: [
    {
      label: 'Header',
      labelKey: 'header',
      desc: 'Add a header',
      icon: 'header',
      command: 'insert',
      matches: ['header', 'heading'],
      priority: 11,
      insertParams: () => ({
        version: 2,
      }),
      shortcut: '/header',
    },
  ] as const,
  toolbarLabel: 'header',
} satisfies CardDeclaration<'header', typeof BaseHeaderNode, readonly [], typeof headerNestedEditors>)
