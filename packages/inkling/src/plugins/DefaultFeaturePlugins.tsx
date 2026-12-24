import type { ComponentType } from 'react'

import { ListPlugin } from '@lexical/react/LexicalListPlugin'

import AtLinkPlugin from './AtLinkPlugin'
import { CardInsertPlugin } from './CardInsertPlugin'
import { CardMenuPlugin } from './CardMenuPlugin'
import EmEnDashPlugin from './EmEnDashPlugin'
import { GatedEmojiPickerPlugin } from './EmojiPickerPlugin'
import FootnotePlugin from './FootnotePlugin'
import HorizontalRulePlugin from './HorizontalRulePlugin'
import InklingSelectorPlugin from './InklingSelectorPlugin'
import { InklingSnippetPlugin } from './InklingSnippetPlugin'
import { InklingTablePlugin } from './InklingTablePlugin'
import MathInlinePlugin from './MathInlinePlugin'
import TypographyPlugin from './TypographyPlugin'
export interface FeaturePluginEntry {
  key: string
  Component: ComponentType
}

export const DEFAULT_FEATURE_PLUGINS: readonly FeaturePluginEntry[] = [
  { key: 'list', Component: ListPlugin },
  { key: 'card-menu', Component: CardMenuPlugin },
  { key: 'snippet', Component: InklingSnippetPlugin },
  { key: 'selector', Component: InklingSelectorPlugin },
  { key: 'emoji-picker', Component: GatedEmojiPickerPlugin },
  { key: 'at-link', Component: AtLinkPlugin },
  { key: 'em-en-dash', Component: EmEnDashPlugin },
  { key: 'typography', Component: TypographyPlugin },

  { key: 'card-insert', Component: CardInsertPlugin },
  { key: 'horizontal-rule', Component: HorizontalRulePlugin },
  { key: 'math-inline', Component: MathInlinePlugin },
  { key: 'table', Component: InklingTablePlugin },
  { key: 'footnote', Component: FootnotePlugin },
]

export const DefaultFeaturePlugins = () => {
  return (
    <>
      {DEFAULT_FEATURE_PLUGINS.map(({ key, Component }) => (
        <Component key={key} />
      ))}
    </>
  )
}

export default DefaultFeaturePlugins
