import type { HtmlNodeInstance } from '@kobato/document/nodes/HtmlNode'

import { $isHtmlNode } from '@kobato/document/nodes/HtmlNode'
import { useContext } from 'react'

import IndicatorIcon from '../assets/icons/inkling-indicator-html.svg?react'
import { CardActionToolbar } from '../components/ui/CardActionToolbar'
import { HtmlCard } from '../components/ui/cards/HtmlCard'
import { useCardIsEditing } from '../context/CardSelectionStoreContext'
import InklingUiPrefsContext from '../context/InklingUiPrefsContext'
import { useCardChrome } from '../hooks/useCardChrome'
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
