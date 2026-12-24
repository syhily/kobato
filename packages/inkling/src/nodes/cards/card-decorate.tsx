import type { DecorateTargetSpec } from '@kobato/document/nodes/cards/card-declaration'
import type { LexicalNode } from 'lexical'
import type { ComponentType, ReactNode, SVGProps } from 'react'

import { CARD_DECLARATIONS, type CardNodeType } from '@kobato/document/nodes/cards/index'

import { renderHorizontalRuleCard } from '../../components/ui/cards/HorizontalRuleCard'
import { renderAudioCard } from '../AudioNodeComponent'
import { renderBookmarkCard } from '../BookmarkNodeComponent'
import { renderButtonCard } from '../ButtonNodeComponent'
import { renderCalloutCard } from '../CalloutNodeComponent'
import { renderCodeBlockCard } from '../CodeBlockNodeComponent'
import { renderFileCard } from '../FileNodeComponent'
import { renderFootnoteDefinitionCard } from '../FootnoteDefinitionNodeComponent'
import { renderGalleryCard } from '../GalleryNodeComponent'
import { renderHeaderCard } from '../header/HeaderNodeComponent'
import { IndicatorIcon as HtmlIndicatorIcon, renderHtmlCard } from '../HtmlNodeComponent'
import { renderImageCard } from '../ImageNodeComponent'
import { renderMathCard } from '../MathNodeComponent'
import { renderToggleCard } from '../ToggleNodeComponent'
import { renderVideoCard } from '../VideoNodeComponent'
import { resolveCardFacts, type CardFacts } from './card-facts'

interface CardDecorateModule {
  render(node: LexicalNode): ReactNode
  IndicatorIcon?: ComponentType<SVGProps<SVGSVGElement>>
}
const CARD_DECORATE_MODULES: Record<CardNodeType, CardDecorateModule> = {
  audio: { render: renderAudioCard },
  bookmark: { render: renderBookmarkCard },
  button: { render: renderButtonCard },
  callout: { render: renderCalloutCard },
  codeblock: { render: renderCodeBlockCard },
  file: { render: renderFileCard },
  footnotedefinition: { render: renderFootnoteDefinitionCard },
  gallery: { render: renderGalleryCard },
  header: { render: renderHeaderCard },
  horizontalrule: { render: renderHorizontalRuleCard },
  html: { render: renderHtmlCard, IndicatorIcon: HtmlIndicatorIcon },
  image: { render: renderImageCard },
  math: { render: renderMathCard },
  toggle: { render: renderToggleCard },
  video: { render: renderVideoCard },
}

export const CARD_DECORATE_TARGETS = CARD_DECLARATIONS.map((declaration) => {
  const decorateTarget: DecorateTargetSpec | undefined =
    'decorateTarget' in declaration ? declaration.decorateTarget : undefined
  const module = CARD_DECORATE_MODULES[declaration.nodeType]
  return Object.assign({}, declaration, {
    decorateTarget,
    render: (node: LexicalNode) => module.render(node),
    IndicatorIcon: decorateTarget?.hasIndicatorIcon ? module.IndicatorIcon : undefined,
  })
})
const CARD_DECORATE_TARGETS_BY_TYPE = new Map(
  CARD_DECORATE_TARGETS.map((target): [string, (typeof CARD_DECORATE_TARGETS)[number]] => [target.nodeType, target]),
)

export interface CardDecorateTarget {
  nodeType: string
  decorateTarget: DecorateTargetSpec | undefined
  render(node: LexicalNode): ReactNode
  IndicatorIcon?: ComponentType<SVGProps<SVGSVGElement>>
}

export function resolveCardDecorateTarget(facts: CardFacts): CardDecorateTarget | undefined {
  if (facts.source === 'builtin') {
    return CARD_DECORATE_TARGETS_BY_TYPE.get(facts.nodeType)
  }
  const { spec } = facts.host
  return {
    nodeType: facts.nodeType,
    decorateTarget: spec.decorateTarget,
    render: (node: LexicalNode) => spec.render(node),
    IndicatorIcon: spec.decorateTarget?.hasIndicatorIcon ? spec.IndicatorIcon : undefined,
  }
}

export function getCardDecorateTarget(nodeType: string): CardDecorateTarget | undefined {
  const facts = resolveCardFacts(nodeType)
  return facts === undefined ? undefined : resolveCardDecorateTarget(facts)
}
