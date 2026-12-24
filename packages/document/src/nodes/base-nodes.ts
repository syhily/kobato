import { AsideNode } from '@kobato/document/nodes/AsideNode'
import { ensureLexicalNodeOwnMethods } from '@kobato/document/nodes/base/ensure-node-own-methods'
import {
  EXTENDED_HEADING_NODE_PAIR,
  EXTENDED_QUOTE_NODE_PAIR,
  EXTENDED_TEXT_NODE_PAIR,
} from '@kobato/document/nodes/base/nodes/extended-node-pairs'
import { INKLING_TABLE_NODES } from '@kobato/document/nodes/table/TableNodes'
import { AutoLinkNode, LinkNode } from '@lexical/link'
import { ListItemNode, ListNode } from '@lexical/list'
import { HeadingNode, QuoteNode } from '@lexical/rich-text'

export const EDITOR_BASE_NODES = [
  ...EXTENDED_TEXT_NODE_PAIR,
  HeadingNode,
  ...EXTENDED_HEADING_NODE_PAIR,
  QuoteNode,
  ...EXTENDED_QUOTE_NODE_PAIR,
  ListNode,
  ListItemNode,
  AsideNode,
  LinkNode,
  AutoLinkNode,
  ...INKLING_TABLE_NODES,
]

ensureLexicalNodeOwnMethods(AsideNode)
