import type { ExportDOMElement } from '@kobato/document/nodes/base/export-dom'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'

export function htmlElement(element: ExportDOMElement): HTMLElement {
  return unsafeCast<HTMLElement>(element)
}
