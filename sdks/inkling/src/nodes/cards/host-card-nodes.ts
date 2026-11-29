import type { LexicalNode } from 'lexical'

import { assembleCardNodeOnce, type CardNodeClass } from '@kobato/inkling/nodes/assemble-card-node'
import { getHostCards } from '@kobato/inkling/nodes/cards/host-card-registry'

export function getHostCardNodes(): CardNodeClass<LexicalNode>[] {
  return getHostCards().map((record) => assembleCardNodeOnce<LexicalNode>(record.spec))
}
