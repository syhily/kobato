import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { type ReactElement, useEffect, useRef } from 'react'

import { isSlashTriggerPress } from './behaviour/card-menu-trigger'
import { CardMenuPopup, type CardMenuPopupHandle } from './CardMenuPopup'
export default function SlashCardMenuPlugin(): ReactElement | null {
  const [editor] = useLexicalComposerContext()
  const popupRef = useRef<CardMenuPopupHandle | null>(null)

  useEffect(() => {
    const triggerMenu = (event: KeyboardEvent) => {
      if (isSlashTriggerPress(editor, event)) {
        popupRef.current?.openMenu()
      }
    }

    window.addEventListener('keypress', triggerMenu)
    return () => {
      window.removeEventListener('keypress', triggerMenu)
    }
  }, [editor])

  return <CardMenuPopup ref={popupRef} anchor="selection" editor={editor} replaceTriggerParagraph trigger="slash" />
}
