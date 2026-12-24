import type { CalloutNodeDataset } from '@kobato/document/nodes/cards/card-commands'

import { assembleCardNodeOnce } from '@kobato/document/nodes/assemble-card-node'
import { calloutDeclaration } from '@kobato/document/nodes/cards/callout.declaration'
export { $isCalloutNode } from '@kobato/document/nodes/base/nodes/callout/CalloutNode'
export type { SerializedCalloutNode } from '@kobato/document/nodes/base/nodes/callout/CalloutNode'
export { INSERT_CALLOUT_COMMAND } from '@kobato/document/nodes/cards/card-commands'
export type { CalloutNodeDataset } from '@kobato/document/nodes/cards/card-commands'

export const CalloutNode = assembleCardNodeOnce(calloutDeclaration)
export type CalloutNodeInstance = InstanceType<typeof CalloutNode>
export const $createCalloutNode = (dataset: CalloutNodeDataset): CalloutNodeInstance => {
  return new CalloutNode(dataset)
}
