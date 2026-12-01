import '@kobato/inkling/register-card-decorate-adapter'
import '@/ui/editor/music-card-picker'
import '@/ui/editor/image-library-pick'
import { KobatoImageNode } from '@kobato/inkling/host-cards'
import { EDITOR_BASE_NODES } from '@kobato/inkling/nodes/base-nodes'
import { getHostCardNodes } from '@kobato/inkling/nodes/cards/host-card-nodes'
import { CodeBlockNode } from '@kobato/inkling/nodes/CodeBlockNode'
import { excludeBaseNodes } from '@kobato/inkling/nodes/exclude-base-nodes'
import { FootnoteRefNode } from '@kobato/inkling/nodes/footnote/FootnoteRefNode'
import { FootnoteDefinitionNode } from '@kobato/inkling/nodes/FootnoteDefinitionNode'
import { HorizontalRuleNode } from '@kobato/inkling/nodes/HorizontalRuleNode'
import { MathInlineNode } from '@kobato/inkling/nodes/math/MathInlineNode'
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
