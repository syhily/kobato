import type { CreateEditorArgs } from 'lexical'

import { AutoLinkNode, LinkNode } from '@lexical/link'
import { ListItemNode, ListNode } from '@lexical/list'
import { HeadingNode, QuoteNode } from '@lexical/rich-text'

import { DEFAULT_BASE_NODES } from '../nodes/base/default-base-nodes'
import { INKLING_TABLE_NODES } from '../nodes/table/TableNodes'

export const DEFAULT_HTML_NODES = [
  HeadingNode,
  LinkNode,
  AutoLinkNode,
  ListItemNode,
  ListNode,
  QuoteNode,

  ...DEFAULT_BASE_NODES,

  ...INKLING_TABLE_NODES,
] satisfies NonNullable<CreateEditorArgs['nodes']>
