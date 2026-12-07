import type { LexicalNode } from 'lexical'
import type { ReactNode } from 'react'

export type CardDecorateImpl = (node: LexicalNode) => ReactNode

let cardDecorateImpl: CardDecorateImpl | undefined

export function registerCardDecorate(impl: CardDecorateImpl): void {
  cardDecorateImpl = impl
}

export function decorateCardNode(node: LexicalNode): ReactNode {
  if (!cardDecorateImpl) {
    throw new Error(
      `[decorateCardNode] no decorate adapter registered — card nodes decorate only inside an editor ` +
        `whose root extension was built by buildInklingRootExtension; ` +
        `tests that attach a root element to an editor they built themselves call ` +
        `registerCardDecorateAdapter() from '@kobato/inkling/nodes/decorate-card'; ` +
        `node type "${node.getType()}" reached decorate() outside that wiring`,
    )
  }
  return cardDecorateImpl(node)
}
