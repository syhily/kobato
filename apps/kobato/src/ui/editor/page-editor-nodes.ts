import '@kobato/inkling/register-card-decorate-adapter'
import '@/ui/editor/music-card-picker'
import '@/ui/editor/image-library-pick'
import { EDITOR_BASE_NODES } from '@kobato/document/nodes/base-nodes'
import { CodeBlockNode } from '@kobato/document/nodes/CodeBlockNode'
import { excludeBaseNodes } from '@kobato/document/nodes/exclude-base-nodes'
import { FootnoteRefNode } from '@kobato/document/nodes/footnote/FootnoteRefNode'
import { HorizontalRuleNode } from '@kobato/document/nodes/HorizontalRuleNode'
import { MathInlineNode } from '@kobato/document/nodes/math/MathInlineNode'
import { KobatoImageNode } from '@kobato/inkling/host-cards'
import { getHostCardNodes } from '@kobato/inkling/nodes/cards/host-card-nodes'
import { FootnoteDefinitionNode } from '@kobato/inkling/nodes/FootnoteDefinitionNode'
import { MathNode } from '@kobato/inkling/nodes/MathNode'

const EDITOR_BASE_WITHOUT_ASIDE = excludeBaseNodes(EDITOR_BASE_NODES, new Set(['aside']))

export const PAGE_EDITOR_NODES = [
  ...EDITOR_BASE_WITHOUT_ASIDE,
  KobatoImageNode,
  CodeBlockNode,
  MathNode,
  HorizontalRuleNode,
  FootnoteDefinitionNode,
  MathInlineNode,
  FootnoteRefNode,
  ...getHostCardNodes(),
]
