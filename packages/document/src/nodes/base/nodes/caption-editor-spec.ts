import type { NestedEditorSpec } from '@kobato/document/nodes/base/card-specs'

import MINIMAL_NODES from '@kobato/document/nodes/MinimalNodes'

export const captionEditorSpecBase = {
  name: 'captionEditor',
  serializedKey: 'caption',
  nodes: MINIMAL_NODES,
} as const satisfies NestedEditorSpec
