import {
  ENTITY_TAIL_NODES,
  EXTENDED_HEADING_NODE_PAIR,
  EXTENDED_QUOTE_NODE_PAIR,
  EXTENDED_TEXT_NODE_PAIR,
} from '@kobato/inkling-internal/nodes/base/inkling-default-nodes'
import { AsideNode } from '@kobato/inkling-internal/nodes/base/nodes/aside/AsideNode'
import { MarkdownNode } from '@kobato/inkling-internal/nodes/base/nodes/markdown/MarkdownNode'
import { CARD_DECLARATIONS } from '@kobato/inkling-internal/nodes/cards'

export const DEFAULT_BASE_NODES = [
  ...EXTENDED_TEXT_NODE_PAIR,
  ...EXTENDED_HEADING_NODE_PAIR,
  ...EXTENDED_QUOTE_NODE_PAIR,
  MarkdownNode,
  AsideNode,
  ...CARD_DECLARATIONS.map((card) => card.baseNode),
  ...ENTITY_TAIL_NODES,
]
