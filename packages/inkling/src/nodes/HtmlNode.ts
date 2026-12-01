import type { HtmlNodeDataset } from '@kobato/inkling/nodes/cards/card-commands'

import { assembleCardNodeOnce } from '@kobato/inkling/nodes/assemble-card-node'
import { htmlDeclaration } from '@kobato/inkling/nodes/cards/html.declaration'
export { $isHtmlNode } from '@kobato/inkling/nodes/base/nodes/html/HtmlNode'
export type { SerializedHtmlNode } from '@kobato/inkling/nodes/base/nodes/html/HtmlNode'
export { INSERT_HTML_COMMAND } from '@kobato/inkling/nodes/cards/card-commands'
export type { HtmlNodeDataset } from '@kobato/inkling/nodes/cards/card-commands'

export const HtmlNode = assembleCardNodeOnce(htmlDeclaration)
export type HtmlNodeInstance = InstanceType<typeof HtmlNode>
export const $createHtmlNode = (dataset: HtmlNodeDataset) => {
  return new HtmlNode(dataset)
}
