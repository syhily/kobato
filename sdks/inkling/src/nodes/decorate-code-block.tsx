import type { CodeBlockNode } from '@kobato/inkling/nodes/CodeBlockNode'
import type { LexicalNode } from 'lexical'
import type { ReactNode } from 'react'

import { unsafeCast } from '@kobato/base/utils/unsafe-cast'
import InklingCardWrapper from '@kobato/inkling/components/InklingCardWrapper'
import { registerCardDecorateFallback } from '@kobato/inkling/nodes/card-decorate-slot'
import { codeBlockDeclaration } from '@kobato/inkling/nodes/cards/codeblock.declaration'
import { renderCodeBlockCard } from '@kobato/inkling/nodes/CodeBlockNodeComponent'

function decorateCodeBlockCard(node: LexicalNode): ReactNode {
  if (node.getType() !== codeBlockDeclaration.nodeType) {
    throw new Error(
      `[decorateCodeBlockCard] the comment decorate fallback renders only the code block; node type ` +
        `"${node.getType()}" reached decorate() — the full card table comes from the barrel's registerCardDecorateAdapter()`,
    )
  }
  return (
    <InklingCardWrapper nodeKey={node.getKey()} wrapperStyle={codeBlockDeclaration.decorateTarget?.wrapperStyle}>
      {renderCodeBlockCard(unsafeCast<CodeBlockNode>(node))}
    </InklingCardWrapper>
  )
}

export function registerCodeBlockDecorateFallback(): void {
  registerCardDecorateFallback(decorateCodeBlockCard)
}
