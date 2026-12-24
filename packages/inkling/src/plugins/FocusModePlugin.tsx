import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useEffect } from 'react'

import { registerFocusMode } from './behaviour/focus-mode'

export const FocusModePlugin = () => {
  const [editor] = useLexicalComposerContext()

  useEffect(() => registerFocusMode(editor), [editor])

  return null
}

export default FocusModePlugin
