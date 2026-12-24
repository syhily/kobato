import type { ToggleNodeDataset } from './cards/card-commands'

import { assembleCardNodeOnce } from './assemble-card-node'
import { toggleDeclaration } from './cards/toggle.declaration'
export { $isToggleNode } from './base/nodes/toggle/ToggleNode'
export type { SerializedToggleNode } from './base/nodes/toggle/ToggleNode'
export { INSERT_TOGGLE_COMMAND } from './cards/card-commands'
export type { ToggleNodeDataset } from './cards/card-commands'

export const ToggleNode = assembleCardNodeOnce(toggleDeclaration)
export type ToggleNodeInstance = InstanceType<typeof ToggleNode>
export const $createToggleNode = (dataset?: ToggleNodeDataset): ToggleNodeInstance => {
  return new ToggleNode(dataset)
}
