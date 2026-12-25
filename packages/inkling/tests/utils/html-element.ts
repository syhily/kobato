import type { ExportDOMElement } from '@kobato/document/nodes/base/export-dom'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'

export function htmlElement(element: ExportDOMElement): HTMLElement {
  return testFixture<HTMLElement>(element)
}
