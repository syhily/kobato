import type { CalloutNodeDataset } from './cards/card-commands'

import { assembleCardNodeOnce } from './assemble-card-node'
import { calloutDeclaration } from './cards/callout.declaration'
export { $isCalloutNode } from './base/nodes/callout/CalloutNode'
export type { SerializedCalloutNode } from './base/nodes/callout/CalloutNode'
export { INSERT_CALLOUT_COMMAND } from './cards/card-commands'
export type { CalloutNodeDataset } from './cards/card-commands'

export const CalloutNode = assembleCardNodeOnce(calloutDeclaration)
export type CalloutNodeInstance = InstanceType<typeof CalloutNode>
export const $createCalloutNode = (dataset: CalloutNodeDataset): CalloutNodeInstance => {
  return new CalloutNode(dataset)
}
