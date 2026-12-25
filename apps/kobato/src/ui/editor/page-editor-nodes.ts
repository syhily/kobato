import '@/ui/editor/music-card-picker'
import '@/ui/editor/image-library-pick'
import { FULL_EDITOR_NODE_TYPES } from '@kobato/api/floor/lexical/node-catalog'
import { ARTICLE_EDITOR_BASE_NODES } from '@kobato/document/nodes/base-nodes'
import { CARD_WRAPPER_NODES } from '@kobato/document/nodes/cards/card-wrappers'
import { FootnoteRefNode } from '@kobato/document/nodes/footnote/FootnoteRefNode'
import { MathInlineNode } from '@kobato/document/nodes/math/MathInlineNode'
import { KobatoImageNode } from '@kobato/inkling/host-cards'
import { getHostCardNodes } from '@kobato/inkling/nodes/cards/host-card-nodes'

const PAGE_NODE_TYPES = new Set<string>(FULL_EDITOR_NODE_TYPES)
const PAGE_WHITELISTED_CARD_NODES = CARD_WRAPPER_NODES.flatMap((card) =>
  card.nodeType !== 'image' && PAGE_NODE_TYPES.has(card.nodeType) ? [card.node] : [],
)

export const PAGE_EDITOR_NODES = [
  ...ARTICLE_EDITOR_BASE_NODES,
  KobatoImageNode,
  ...PAGE_WHITELISTED_CARD_NODES,
  MathInlineNode,
  FootnoteRefNode,
  ...getHostCardNodes(),
]
