import type { HtmlNodeDataset } from './cards/card-commands'

import { assembleCardNodeOnce } from './assemble-card-node'
import { htmlDeclaration } from './cards/html.declaration'
export { $isHtmlNode } from './base/nodes/html/HtmlNode'
export type { SerializedHtmlNode } from './base/nodes/html/HtmlNode'
export { INSERT_HTML_COMMAND } from './cards/card-commands'
export type { HtmlNodeDataset } from './cards/card-commands'

export const HtmlNode = assembleCardNodeOnce(htmlDeclaration)
export type HtmlNodeInstance = InstanceType<typeof HtmlNode>
export const $createHtmlNode = (dataset: HtmlNodeDataset) => {
  return new HtmlNode(dataset)
}
