export type { GeneratedDecoratorNodeBase } from '@kobato/inkling/nodes/base/generate-decorator-node'
export { $updateCardNode } from '@kobato/inkling/nodes/base/update-card-node'
export type * from '@kobato/inkling/nodes/base/export-dom'
export { ensureLexicalNodeOwnMethods } from '@kobato/inkling/nodes/base/ensure-node-own-methods'

import { AtLinkNode, AtLinkSearchNode } from '@kobato/inkling/nodes/base/nodes/at-link/index'
import {
  EXTENDED_HEADING_NODE_PAIR,
  EXTENDED_QUOTE_NODE_PAIR,
  EXTENDED_TEXT_NODE_PAIR,
} from '@kobato/inkling/nodes/base/nodes/extended-node-pairs'
import { TKNode } from '@kobato/inkling/nodes/base/nodes/TKNode'
import { ZWNJNode } from '@kobato/inkling/nodes/base/nodes/zwnj/ZWNJNode'
import { linebreakSerializers } from '@kobato/inkling/nodes/base/serializers/linebreak'
import { paragraphSerializers } from '@kobato/inkling/nodes/base/serializers/paragraph'
import { FootnoteRefNode } from '@kobato/inkling/nodes/footnote/FootnoteRefNode'
import { MathInlineNode } from '@kobato/inkling/nodes/math/MathInlineNode'

export * from '@kobato/inkling/nodes/base/InklingDecoratorNode'
export * from '@kobato/inkling/nodes/base/nodes/image/ImageNode'
export * from '@kobato/inkling/nodes/base/nodes/codeblock/CodeBlockNode'
export * from '@kobato/inkling/nodes/base/nodes/markdown/MarkdownNode'
export * from '@kobato/inkling/nodes/base/nodes/video/VideoNode'
export * from '@kobato/inkling/nodes/base/nodes/audio/AudioNode'
export * from '@kobato/inkling/nodes/base/nodes/callout/CalloutNode'
export * from '@kobato/inkling/nodes/base/nodes/aside/AsideNode'
export * from '@kobato/inkling/nodes/base/nodes/horizontalrule/HorizontalRuleNode'
export * from '@kobato/inkling/nodes/base/nodes/html/HtmlNode'
export * from '@kobato/inkling/nodes/base/nodes/toggle/ToggleNode'
export * from '@kobato/inkling/nodes/base/nodes/button/ButtonNode'
export * from '@kobato/inkling/nodes/base/nodes/bookmark/BookmarkNode'
export * from '@kobato/inkling/nodes/base/nodes/file/FileNode'
export * from '@kobato/inkling/nodes/base/nodes/header/HeaderNode'
export * from '@kobato/inkling/nodes/base/nodes/gallery/GalleryNode'
export * from '@kobato/inkling/nodes/base/nodes/math/MathNode'
export * from '@kobato/inkling/nodes/base/nodes/ExtendedTextNode'
export * from '@kobato/inkling/nodes/base/nodes/ExtendedHeadingNode'
export * from '@kobato/inkling/nodes/base/nodes/ExtendedQuoteNode'
export * from '@kobato/inkling/nodes/base/nodes/TKNode'
export * from '@kobato/inkling/nodes/base/nodes/at-link/index'
export * from '@kobato/inkling/nodes/base/nodes/zwnj/ZWNJNode'
export * from '@kobato/inkling/nodes/base/nodes/footnotedefinition/FootnoteDefinitionNode'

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

export { EXTENDED_HEADING_NODE_PAIR, EXTENDED_QUOTE_NODE_PAIR, EXTENDED_TEXT_NODE_PAIR }

export const ENTITY_TAIL_NODES = [TKNode, AtLinkNode, AtLinkSearchNode, ZWNJNode, MathInlineNode, FootnoteRefNode]
