import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { mergeRegister } from 'lexical'
import { useEffect } from 'react'

import { dispatchEditMathInlineAtTarget, registerMathInlineEnter } from './behaviour/math-inline'
export function MathInlinePlugin() {
  const [editor] = useLexicalComposerContext()
  useEffect(() => {
    const onDoubleClick = (event: MouseEvent) => {
      dispatchEditMathInlineAtTarget(editor, event.target)
    }
    document.addEventListener('dblclick', onDoubleClick)
    return mergeRegister(registerMathInlineEnter(editor), () => {
      document.removeEventListener('dblclick', onDoubleClick)
    })
  }, [editor])

  return null
}

export default MathInlinePlugin
