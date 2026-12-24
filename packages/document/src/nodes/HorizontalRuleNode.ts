import { assembleCardNodeOnce } from './assemble-card-node'
import { horizontalRuleDeclaration } from './cards/horizontalrule.declaration'

export { $isHorizontalRuleNode } from './base/nodes/horizontalrule/HorizontalRuleNode'
export { INSERT_HORIZONTAL_RULE_COMMAND } from './cards/card-commands'

export const HorizontalRuleNode = assembleCardNodeOnce(horizontalRuleDeclaration)
export type HorizontalRuleNodeInstance = InstanceType<typeof HorizontalRuleNode>
export function $createHorizontalRuleNode() {
  return new HorizontalRuleNode()
}
