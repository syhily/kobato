import type { NestedEditorSpec } from '../card-specs'

import MINIMAL_NODES from '../../MinimalNodes'

export const captionEditorSpecBase = {
  name: 'captionEditor',
  serializedKey: 'caption',
  nodes: MINIMAL_NODES,
} as const satisfies NestedEditorSpec
