import { CARD_DECLARATIONS } from '../cards/index'
import { ENTITY_TAIL_NODES } from './inkling-default-nodes'
import { AsideNode } from './nodes/aside/AsideNode'
import {
  EXTENDED_HEADING_NODE_PAIR,
  EXTENDED_QUOTE_NODE_PAIR,
  EXTENDED_TEXT_NODE_PAIR,
} from './nodes/extended-node-pairs'
import { MarkdownNode } from './nodes/markdown/MarkdownNode'

export const DEFAULT_BASE_NODES = [
  ...EXTENDED_TEXT_NODE_PAIR,
  ...EXTENDED_HEADING_NODE_PAIR,
  ...EXTENDED_QUOTE_NODE_PAIR,
  MarkdownNode,
  AsideNode,
  ...CARD_DECLARATIONS.map((card) => card.baseNode),
  ...ENTITY_TAIL_NODES,
]
