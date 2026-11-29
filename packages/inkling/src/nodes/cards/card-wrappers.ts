import type { LexicalNode } from 'lexical'

import { assembleCardNodeOnce } from '@kobato/inkling/nodes/assemble-card-node'
import { CARD_DECLARATIONS } from '@kobato/inkling/nodes/cards/index'

export const CARD_WRAPPER_NODES = CARD_DECLARATIONS.map((declaration) =>
  Object.assign({}, declaration, { node: assembleCardNodeOnce<LexicalNode>(declaration) }),
)
