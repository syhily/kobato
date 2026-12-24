import type { RefObject } from 'react'

import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'

import { $removeLink, $selectLinkText, type HoveredLink } from '../../plugins/behaviour/link-editing'
import FloatingToolbar from './FloatingToolbar'
import { LinkToolbar } from './LinkToolbar'
interface FloatingLinkToolbarProps {
  anchorElem: HTMLElement
  hoveredLink: HoveredLink | null

  toolbarRef: RefObject<HTMLDivElement | null>
  onEditLink: (data: { href: string }) => void
  onRemoveLink: () => void
}

export function FloatingLinkToolbar({
  anchorElem,
  hoveredLink,
  toolbarRef,
  onEditLink,
  onRemoveLink,
}: FloatingLinkToolbarProps) {
  const [editor] = useLexicalComposerContext()

  const onEdit = () => {
    if (!hoveredLink) {
      return
    }
    editor.update(() => {
      if ($selectLinkText(hoveredLink.linkNode)) {
        onEditLink({ href: hoveredLink.href })
      }
    })
  }

  const onRemove = () => {
    if (!hoveredLink) {
      return
    }
    editor.update(() => {
      $removeLink(editor, hoveredLink.linkNode)
    })
    onRemoveLink()
  }

  if (!hoveredLink) {
    return null
  }
  return (
    <FloatingToolbar
      anchorElem={anchorElem}
      controlOpacity={true}
      editor={editor}
      isVisible={true}
      targetElem={hoveredLink.targetElem}
      toolbarRef={toolbarRef}
    >
      <LinkToolbar href={hoveredLink.href} onEdit={onEdit} onRemove={onRemove} />
    </FloatingToolbar>
  )
}
