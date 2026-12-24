import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useEffect } from 'react'

import { useFootnoteHandle } from '../context/FootnoteHandleContext'
import { publishFootnoteMaps, registerFootnotes } from './behaviour/footnotes'

export const FootnotePlugin = () => {
  const [editor] = useLexicalComposerContext()
  const footnoteHandle = useFootnoteHandle()
  useEffect(() => {
    publishFootnoteMaps(editor, footnoteHandle)
    return registerFootnotes(editor, footnoteHandle)
  }, [editor, footnoteHandle])

  return null
}

export default FootnotePlugin
