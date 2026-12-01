import { AtLinkNode, AtLinkSearchNode } from '@kobato/inkling/nodes/base/nodes/at-link/index'
import { TKNode } from '@kobato/inkling/nodes/base/nodes/TKNode'
import { ZWNJNode } from '@kobato/inkling/nodes/base/nodes/zwnj/ZWNJNode'
import { linebreakSerializers } from '@kobato/inkling/nodes/base/serializers/linebreak'
import { paragraphSerializers } from '@kobato/inkling/nodes/base/serializers/paragraph'
import { FootnoteRefNode } from '@kobato/inkling/nodes/footnote/FootnoteRefNode'
import { MathInlineNode } from '@kobato/inkling/nodes/math/MathInlineNode'

const serializers = {
  linebreak: linebreakSerializers,
  paragraph: paragraphSerializers,
}

export const DEFAULT_CONFIG = {
  html: {
    import: {
      ...serializers.linebreak.import,
      ...serializers.paragraph.import,
    },
  },
}

export const ENTITY_TAIL_NODES = [TKNode, AtLinkNode, AtLinkSearchNode, ZWNJNode, MathInlineNode, FootnoteRefNode]
