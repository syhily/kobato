import type { ElementNode } from 'lexical'

/* c8 ignore start */
import type { ElementTransformer, ExportChildren } from '../index'

import { getTableCellTag } from '../../../../nodes/table/table-facts'
import { $isTableCellNode, $isTableNode, $isTableRowNode } from '../../../../nodes/table/TableNodes'
/* c8 ignore stop */

export const tableTransformer: ElementTransformer = {
  export(node: ElementNode, exportChildren: ExportChildren) {
    if (!$isTableNode(node)) {
      return null
    }

    const rows = node
      .getChildren()
      .filter($isTableRowNode)
      .map((row) => {
        const cells = row
          .getChildren()
          .filter($isTableCellNode)
          .map((cell) => {
            const tag = getTableCellTag(cell)
            return `<${tag}>${exportChildren(cell)}</${tag}>`
          })
          .join('')
        return `<tr>${cells}</tr>`
      })
      .join('')

    return `<table>${rows}</table>`
  },
}
