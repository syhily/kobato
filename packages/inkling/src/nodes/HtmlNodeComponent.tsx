import type { HtmlNodeInstance } from '@kobato/document/nodes/HtmlNode'

import { $isHtmlNode } from '@kobato/document/nodes/HtmlNode'
import IndicatorIcon from '@kobato/inkling/assets/icons/inkling-indicator-html.svg?react'
import { CardActionToolbar } from '@kobato/inkling/components/ui/CardActionToolbar'
import { HtmlCard } from '@kobato/inkling/components/ui/cards/HtmlCard'
import { useCardIsEditing } from '@kobato/inkling/context/CardSelectionStoreContext'
import InklingUiPrefsContext from '@kobato/inkling/context/InklingUiPrefsContext'
import { useCardChrome } from '@kobato/inkling/hooks/useCardChrome'
import { useContext } from 'react'
export function HtmlNodeComponent({ nodeKey, html }: { nodeKey: string; html?: string }) {
  const { setField } = useCardChrome(nodeKey, $isHtmlNode)
  const { darkMode } = useContext(InklingUiPrefsContext)

  const isEditing = useCardIsEditing(nodeKey)

  const updateHtml = setField('html')

  return (
    <>
      <HtmlCard darkMode={darkMode} html={html} isEditing={isEditing} updateHtml={updateHtml} />

      <CardActionToolbar editDataTestId="edit-html" nodeKey={nodeKey} />
    </>
  )
}

export { IndicatorIcon }

export function renderHtmlCard(node: HtmlNodeInstance) {
  return <HtmlNodeComponent html={node.html} nodeKey={node.getKey()} />
}
