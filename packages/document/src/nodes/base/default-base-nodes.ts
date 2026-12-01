import { ENTITY_TAIL_NODES } from '@kobato/document/nodes/base/inkling-default-nodes'
import { AsideNode } from '@kobato/document/nodes/base/nodes/aside/AsideNode'
import {
  EXTENDED_HEADING_NODE_PAIR,
  EXTENDED_QUOTE_NODE_PAIR,
  EXTENDED_TEXT_NODE_PAIR,
} from '@kobato/document/nodes/base/nodes/extended-node-pairs'
import { MarkdownNode } from '@kobato/document/nodes/base/nodes/markdown/MarkdownNode'
import { CARD_DECLARATIONS } from '@kobato/document/nodes/cards/index'

export const DEFAULT_BASE_NODES = [
  ...EXTENDED_TEXT_NODE_PAIR,
  ...EXTENDED_HEADING_NODE_PAIR,
  ...EXTENDED_QUOTE_NODE_PAIR,
  MarkdownNode,
  AsideNode,
  ...CARD_DECLARATIONS.map((card) => card.baseNode),
  ...ENTITY_TAIL_NODES,
]
