import type { LexicalNode } from 'lexical'

import { assembleCardNodeOnce, type CardNodeClass } from '@kobato/document/nodes/assemble-card-node'
import { getHostCards } from '@kobato/document/nodes/cards/host-card-registry'

export function getHostCardNodes(): CardNodeClass<LexicalNode>[] {
  return getHostCards().map((record) => assembleCardNodeOnce<LexicalNode>(record.spec))
}
