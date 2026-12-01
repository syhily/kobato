import type { RenderContext } from '@kobato/document/nodes/base/render-context'
/* c8 ignore start */
import type { ElementNode } from 'lexical'

import { listTransformer } from '@kobato/document/html/renderer/transformers/element/list'
import { simpleElementTransformers } from '@kobato/document/html/renderer/transformers/element/simple-transformers'
import { tableTransformer } from '@kobato/document/html/renderer/transformers/element/table'
/* c8 ignore stop */

export type ExportChildren = (node: ElementNode) => string
export type ElementTransformer = {
  export: (node: ElementNode, exportChildren: ExportChildren, context: RenderContext) => string | null
}

const elementTransformers: ElementTransformer[] = [...simpleElementTransformers, listTransformer, tableTransformer]

export default elementTransformers
