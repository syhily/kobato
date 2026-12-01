import type { ButtonNodeInstance } from '@kobato/document/nodes/ButtonNode'
import type { ChangeEvent } from 'react'

import { $isButtonNode } from '@kobato/document/nodes/base/nodes/button/ButtonNode'
import { CardActionToolbar } from '@kobato/inkling/components/ui/CardActionToolbar'
import { ButtonCard } from '@kobato/inkling/components/ui/cards/ButtonCard'
import { useCardIsEditing } from '@kobato/inkling/context/CardSelectionStoreContext'
import { useCardChrome } from '@kobato/inkling/hooks/useCardChrome'
import { useInklingLabels } from '@kobato/inkling/hooks/useInklingLabels'
import { type NodeKey } from 'lexical'
export interface ButtonNodeComponentProps {
  alignment?: string
  buttonText?: string
  buttonPlaceholder?: string
  buttonUrl?: string
  nodeKey: NodeKey
}

export function ButtonNodeComponent({
  alignment,
  buttonText,
  buttonPlaceholder,
  buttonUrl,
  nodeKey,
}: ButtonNodeComponentProps) {
  const labels = useInklingLabels()
  const resolvedButtonPlaceholder = buttonPlaceholder ?? labels['button.text.placeholder']
  const { write, setField } = useCardChrome(nodeKey, $isButtonNode)
  const isEditing = useCardIsEditing(nodeKey)

  const handleButtonTextChange = (event: ChangeEvent<HTMLInputElement>): void => {
    write((node) => {
      node.buttonText = event.target.value
    })
  }

  const handleButtonUrlChange = setField('buttonUrl')

  const handleAlignmentChange = setField('alignment')

  return (
    <>
      <ButtonCard
        alignment={alignment}
        buttonPlaceholder={resolvedButtonPlaceholder}
        buttonText={buttonText}
        buttonUrl={buttonUrl}
        handleAlignmentChange={handleAlignmentChange}
        handleButtonTextChange={handleButtonTextChange}
        handleButtonUrlChange={handleButtonUrlChange}
        isEditing={isEditing}
      />

      <CardActionToolbar editDataTestId="edit-button-card" nodeKey={nodeKey} />
    </>
  )
}

export function renderButtonCard(node: ButtonNodeInstance) {
  return (
    <ButtonNodeComponent
      alignment={node.alignment}
      buttonText={node.buttonText}
      buttonUrl={node.buttonUrl}
      nodeKey={node.getKey()}
    />
  )
}
