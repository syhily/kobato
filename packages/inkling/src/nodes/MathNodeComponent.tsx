import type { MathNodeInstance } from '@kobato/inkling/nodes/MathNode'

import { CardActionToolbar } from '@kobato/inkling/components/ui/CardActionToolbar'
import { MathCard } from '@kobato/inkling/components/ui/cards/MathCard'
import { useCardIsEditing } from '@kobato/inkling/context/CardSelectionStoreContext'
import { useInklingMathSettings } from '@kobato/inkling/context/InklingHostIntegrationContext'
import { useCardChrome } from '@kobato/inkling/hooks/useCardChrome'
import { useReselectOnEscape } from '@kobato/inkling/hooks/useReselectOnEscape'
import { $isMathNode } from '@kobato/inkling/nodes/MathNode'
import { type NodeKey } from 'lexical'

export interface MathNodeComponentProps {
  nodeKey: NodeKey
  tex?: string
  mathml?: string
  svg?: string
}

export function MathNodeComponent({ nodeKey, tex, mathml, svg }: MathNodeComponentProps) {
  const { setField } = useCardChrome(nodeKey, $isMathNode)
  const { renderMath } = useInklingMathSettings()
  const isEditing = useCardIsEditing(nodeKey)
  const exitEditMode = useReselectOnEscape(nodeKey)

  const updateTex = setField('tex')

  return (
    <>
      <MathCard
        isEditing={isEditing}
        mathml={mathml}
        renderMath={renderMath}
        svg={svg}
        tex={tex}
        updateTex={updateTex}
        onEscape={exitEditMode}
      />
      <CardActionToolbar editDataTestId="edit-math-card" nodeKey={nodeKey} />
    </>
  )
}

export function renderMathCard(node: MathNodeInstance) {
  return <MathNodeComponent mathml={node.mathml} nodeKey={node.getKey()} svg={node.svg} tex={node.tex} />
}
