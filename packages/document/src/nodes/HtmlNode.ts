import type { HtmlNodeDataset } from '@kobato/document/nodes/cards/card-commands'

import { assembleCardNodeOnce } from '@kobato/document/nodes/assemble-card-node'
import { htmlDeclaration } from '@kobato/document/nodes/cards/html.declaration'
export { $isHtmlNode } from '@kobato/document/nodes/base/nodes/html/HtmlNode'
export type { SerializedHtmlNode } from '@kobato/document/nodes/base/nodes/html/HtmlNode'
export { INSERT_HTML_COMMAND } from '@kobato/document/nodes/cards/card-commands'
export type { HtmlNodeDataset } from '@kobato/document/nodes/cards/card-commands'

export const HtmlNode = assembleCardNodeOnce(htmlDeclaration)
export type HtmlNodeInstance = InstanceType<typeof HtmlNode>
export const $createHtmlNode = (dataset: HtmlNodeDataset) => {
  return new HtmlNode(dataset)
}
