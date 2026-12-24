import type { ButtonNodeDataset } from './cards/card-commands'

import { assembleCardNodeOnce } from './assemble-card-node'
import { buttonDeclaration } from './cards/button.declaration'
export { $isButtonNode } from './base/nodes/button/ButtonNode'
export type { SerializedButtonNode } from './base/nodes/button/ButtonNode'
export { INSERT_BUTTON_COMMAND } from './cards/card-commands'
export type { ButtonNodeDataset } from './cards/card-commands'

export const ButtonNode = assembleCardNodeOnce(buttonDeclaration)
export type ButtonNodeInstance = InstanceType<typeof ButtonNode>
export const $createButtonNode = (dataset?: ButtonNodeDataset): ButtonNodeInstance => {
  return new ButtonNode(dataset)
}
