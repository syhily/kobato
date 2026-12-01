import { EDITOR_BASE_NODES } from '@kobato/document/nodes/base-nodes'
import { ENTITY_TAIL_NODES } from '@kobato/document/nodes/base/inkling-default-nodes'
import { CARD_WRAPPER_NODES } from '@kobato/document/nodes/cards/card-wrappers'

const CARDS = CARD_WRAPPER_NODES

const DEFAULT_NODES = [...EDITOR_BASE_NODES, ...CARDS.map((card) => card.node), ...ENTITY_TAIL_NODES]
export default DEFAULT_NODES
