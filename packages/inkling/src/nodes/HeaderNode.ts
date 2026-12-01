import type { HeaderNodeDataset } from '@kobato/inkling/nodes/cards/card-commands'

import { assembleCardNodeOnce } from '@kobato/inkling/nodes/assemble-card-node'
import { headerDeclaration } from '@kobato/inkling/nodes/cards/header.declaration'
export { $isHeaderNode } from '@kobato/inkling/nodes/base/nodes/header/HeaderNode'
export { INSERT_HEADER_COMMAND } from '@kobato/inkling/nodes/cards/card-commands'
export type { HeaderNodeDataset } from '@kobato/inkling/nodes/cards/card-commands'

export const HeaderNode = assembleCardNodeOnce(headerDeclaration)
export type HeaderNodeInstance = InstanceType<typeof HeaderNode>
export const $createHeaderNode = (dataset: HeaderNodeDataset): HeaderNodeInstance => {
  return new HeaderNode(dataset)
}
