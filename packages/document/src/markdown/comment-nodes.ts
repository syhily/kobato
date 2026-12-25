import {
  EXTENDED_QUOTE_NODE_PAIR,
  EXTENDED_TEXT_NODE_PAIR,
} from '@kobato/document/nodes/base/nodes/extended-node-pairs'
import { CodeBlockNode } from '@kobato/document/nodes/CodeBlockNode'
import { AutoLinkNode, LinkNode } from '@lexical/link'
import { ListItemNode, ListNode } from '@lexical/list'
import { QuoteNode } from '@lexical/rich-text'

export const COMMENT_EDITOR_NODES = [
  ...EXTENDED_TEXT_NODE_PAIR,
  QuoteNode,
  ...EXTENDED_QUOTE_NODE_PAIR,
  ListNode,
  ListItemNode,
  LinkNode,
  AutoLinkNode,
  CodeBlockNode,
]
