import type { HeaderNodeDataset } from '@kobato/document/nodes/cards/card-commands'

import { assembleCardNodeOnce } from '@kobato/document/nodes/assemble-card-node'
import { headerDeclaration } from '@kobato/document/nodes/cards/header.declaration'
export { $isHeaderNode } from '@kobato/document/nodes/base/nodes/header/HeaderNode'
export { INSERT_HEADER_COMMAND } from '@kobato/document/nodes/cards/card-commands'
export type { HeaderNodeDataset } from '@kobato/document/nodes/cards/card-commands'

export const HeaderNode = assembleCardNodeOnce(headerDeclaration)
export type HeaderNodeInstance = InstanceType<typeof HeaderNode>
export const $createHeaderNode = (dataset: HeaderNodeDataset): HeaderNodeInstance => {
  return new HeaderNode(dataset)
}
