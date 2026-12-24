import { assembleCardNodeOnce } from '@kobato/document/nodes/assemble-card-node'
import { horizontalRuleDeclaration } from '@kobato/document/nodes/cards/horizontalrule.declaration'

export { $isHorizontalRuleNode } from '@kobato/document/nodes/base/nodes/horizontalrule/HorizontalRuleNode'
export { INSERT_HORIZONTAL_RULE_COMMAND } from '@kobato/document/nodes/cards/card-commands'

export const HorizontalRuleNode = assembleCardNodeOnce(horizontalRuleDeclaration)
export type HorizontalRuleNodeInstance = InstanceType<typeof HorizontalRuleNode>
export function $createHorizontalRuleNode() {
  return new HorizontalRuleNode()
}
