import { BaseMathNode } from '../base/nodes/math/MathNode'
import { checkedCardDeclaration, type CardDeclaration } from './card-declaration'

export const mathDeclaration = checkedCardDeclaration({
  nodeType: 'math',
  baseNode: BaseMathNode,
  decorateTarget: {
    width: 'regular',
  },
  menu: [
    {
      label: 'Math',
      labelKey: 'math',
      desc: 'Block math (KaTeX)',
      icon: 'math',
      command: 'insert',
      matches: ['math', 'katex', 'tex', 'formula'],
      priority: 17,
      shortcut: '/math',
    },
  ] as const,
  insert: { openInEditMode: true },
  toolbarLabel: 'math',
} satisfies CardDeclaration<'math', typeof BaseMathNode, readonly [], readonly []>)
