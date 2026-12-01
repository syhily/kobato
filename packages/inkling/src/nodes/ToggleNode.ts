import type { ToggleNodeDataset } from '@kobato/inkling/nodes/cards/card-commands'

import { assembleCardNodeOnce } from '@kobato/inkling/nodes/assemble-card-node'
import { toggleDeclaration } from '@kobato/inkling/nodes/cards/toggle.declaration'
export { $isToggleNode } from '@kobato/inkling/nodes/base/nodes/toggle/ToggleNode'
export type { SerializedToggleNode } from '@kobato/inkling/nodes/base/nodes/toggle/ToggleNode'
export { INSERT_TOGGLE_COMMAND } from '@kobato/inkling/nodes/cards/card-commands'
export type { ToggleNodeDataset } from '@kobato/inkling/nodes/cards/card-commands'

export const ToggleNode = assembleCardNodeOnce(toggleDeclaration)
export type ToggleNodeInstance = InstanceType<typeof ToggleNode>
export const $createToggleNode = (dataset?: ToggleNodeDataset): ToggleNodeInstance => {
  return new ToggleNode(dataset)
}
