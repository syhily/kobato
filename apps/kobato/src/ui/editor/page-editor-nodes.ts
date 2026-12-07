import '@/ui/editor/music-card-picker'
import '@/ui/editor/image-library-pick'
import { FULL_EDITOR_NODE_TYPES } from '@kobato/api/floor/lexical/node-whitelist'
import { EDITOR_BASE_NODES } from '@kobato/document/nodes/base-nodes'
import { CARD_WRAPPER_NODES } from '@kobato/document/nodes/cards/card-wrappers'
import { excludeBaseNodes } from '@kobato/document/nodes/exclude-base-nodes'
import { FootnoteRefNode } from '@kobato/document/nodes/footnote/FootnoteRefNode'
import { MathInlineNode } from '@kobato/document/nodes/math/MathInlineNode'
import { KobatoImageNode } from '@kobato/inkling/host-cards'
import { getHostCardNodes } from '@kobato/inkling/nodes/cards/host-card-nodes'

const EDITOR_BASE_WITHOUT_ASIDE = excludeBaseNodes(EDITOR_BASE_NODES, new Set(['aside']))

const PAGE_NODE_TYPES = new Set<string>(FULL_EDITOR_NODE_TYPES)
const PAGE_WHITELISTED_CARD_NODES = CARD_WRAPPER_NODES.flatMap((card) =>
  card.nodeType !== 'image' && PAGE_NODE_TYPES.has(card.nodeType) ? [card.node] : [],
)

export const PAGE_EDITOR_NODES = [
  ...EDITOR_BASE_WITHOUT_ASIDE,
  KobatoImageNode,
  ...PAGE_WHITELISTED_CARD_NODES,
  MathInlineNode,
  FootnoteRefNode,
  ...getHostCardNodes(),
]
