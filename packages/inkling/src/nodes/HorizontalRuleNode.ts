import { assembleCardNodeOnce } from '@kobato/inkling/nodes/assemble-card-node'
import { horizontalRuleDeclaration } from '@kobato/inkling/nodes/cards/horizontalrule.declaration'

export { $isHorizontalRuleNode } from '@kobato/inkling/nodes/base/nodes/horizontalrule/HorizontalRuleNode'
export { INSERT_HORIZONTAL_RULE_COMMAND } from '@kobato/inkling/nodes/cards/card-commands'

export const HorizontalRuleNode = assembleCardNodeOnce(horizontalRuleDeclaration)
export type HorizontalRuleNodeInstance = InstanceType<typeof HorizontalRuleNode>
export function $createHorizontalRuleNode() {
  return new HorizontalRuleNode()
}
