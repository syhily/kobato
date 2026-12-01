import type { MathNodeDataset } from '@kobato/document/nodes/cards/card-commands'

import { assembleCardNodeOnce } from '@kobato/document/nodes/assemble-card-node'
import { mathDeclaration } from '@kobato/document/nodes/cards/math.declaration'
export { $isMathNode } from '@kobato/document/nodes/base/nodes/math/MathNode'
export { INSERT_MATH_COMMAND } from '@kobato/document/nodes/cards/card-commands'
export type { MathNodeDataset } from '@kobato/document/nodes/cards/card-commands'

export const MathNode = assembleCardNodeOnce(mathDeclaration)
export type MathNodeInstance = InstanceType<typeof MathNode>
export function $createMathNode(dataset: MathNodeDataset): MathNodeInstance {
  return new MathNode(dataset)
}
