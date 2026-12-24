import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useEffect } from 'react'

import { registerHorizontalRuleInsert, registerHorizontalRuleScan } from './behaviour/horizontal-rule'

export const HorizontalRulePlugin = () => {
  const [editor] = useLexicalComposerContext()

  useEffect(() => registerHorizontalRuleInsert(editor), [editor])
  useEffect(() => registerHorizontalRuleScan(editor), [editor])

  return null
}

export default HorizontalRulePlugin
