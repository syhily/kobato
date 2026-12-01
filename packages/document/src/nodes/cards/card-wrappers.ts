import type { LexicalNode } from 'lexical'

import { assembleCardNodeOnce } from '@kobato/document/nodes/assemble-card-node'
import { CARD_DECLARATIONS } from '@kobato/document/nodes/cards/index'

export const CARD_WRAPPER_NODES = CARD_DECLARATIONS.map((declaration) =>
  Object.assign({}, declaration, { node: assembleCardNodeOnce<LexicalNode>(declaration) }),
)
