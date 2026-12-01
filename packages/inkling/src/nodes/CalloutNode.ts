import type { CalloutNodeDataset } from '@kobato/inkling/nodes/cards/card-commands'

import { assembleCardNodeOnce } from '@kobato/inkling/nodes/assemble-card-node'
import { calloutDeclaration } from '@kobato/inkling/nodes/cards/callout.declaration'
export { $isCalloutNode } from '@kobato/inkling/nodes/base/nodes/callout/CalloutNode'
export type { SerializedCalloutNode } from '@kobato/inkling/nodes/base/nodes/callout/CalloutNode'
export { INSERT_CALLOUT_COMMAND } from '@kobato/inkling/nodes/cards/card-commands'
export type { CalloutNodeDataset } from '@kobato/inkling/nodes/cards/card-commands'

export const CalloutNode = assembleCardNodeOnce(calloutDeclaration)
export type CalloutNodeInstance = InstanceType<typeof CalloutNode>
export const $createCalloutNode = (dataset: CalloutNodeDataset): CalloutNodeInstance => {
  return new CalloutNode(dataset)
}
