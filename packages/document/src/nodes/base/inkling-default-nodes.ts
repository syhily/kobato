import { FootnoteRefNode } from '../footnote/FootnoteRefNode'
import { MathInlineNode } from '../math/MathInlineNode'
import { AtLinkNode, AtLinkSearchNode } from './nodes/at-link/index'
import { TKNode } from './nodes/TKNode'
import { ZWNJNode } from './nodes/zwnj/ZWNJNode'
import { linebreakSerializers } from './serializers/linebreak'
import { paragraphSerializers } from './serializers/paragraph'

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
