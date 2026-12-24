import type { ButtonNodeDataset } from '@kobato/document/nodes/cards/card-commands'

import { assembleCardNodeOnce } from '@kobato/document/nodes/assemble-card-node'
import { buttonDeclaration } from '@kobato/document/nodes/cards/button.declaration'
export { $isButtonNode } from '@kobato/document/nodes/base/nodes/button/ButtonNode'
export type { SerializedButtonNode } from '@kobato/document/nodes/base/nodes/button/ButtonNode'
export { INSERT_BUTTON_COMMAND } from '@kobato/document/nodes/cards/card-commands'
export type { ButtonNodeDataset } from '@kobato/document/nodes/cards/card-commands'

export const ButtonNode = assembleCardNodeOnce(buttonDeclaration)
export type ButtonNodeInstance = InstanceType<typeof ButtonNode>
export const $createButtonNode = (dataset?: ButtonNodeDataset): ButtonNodeInstance => {
  return new ButtonNode(dataset)
}
