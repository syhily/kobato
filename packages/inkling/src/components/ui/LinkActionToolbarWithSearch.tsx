import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useCallback, useMemo, useRef } from 'react'

import { useInklingLinkingSettings } from '../../context/InklingHostIntegrationContext'
import { useSelectionAnchoredPopup } from '../../hooks/useSelectionAnchoredPopup'
import { $applyLinkToSelection } from '../../plugins/behaviour/link-editing'
import trackEvent from '../../utils/analytics'
import { isInternalUrl } from '../../utils/is-internal-url'
import { createSelectionAnchor } from '../../utils/selection-anchored-popup'
import { LinkInput } from './LinkInput'
import Portal from './Portal'
interface LinkActionToolbarWithSearchProps {
  anchorElem: HTMLElement
  href?: string
  onClose: () => void
}

export function LinkActionToolbarWithSearch({ anchorElem, href, onClose }: LinkActionToolbarWithSearchProps) {
  const [editor] = useLexicalComposerContext()
  const { siteUrl } = useInklingLinkingSettings()

  const linkToolbarRef = useRef<HTMLDivElement | null>(null)

  const anchor = useMemo(() => createSelectionAnchor(editor), [editor])
  const containerRect = useCallback(() => anchorElem.parentElement?.getBoundingClientRect() ?? null, [anchorElem])
  useSelectionAnchoredPopup({ editor, popupRef: linkToolbarRef, anchor, containerRect, aboveGap: 55 })

  const onLinkUpdate = (updatedHref: string, type?: string) => {
    editor.update(() => {
      $applyLinkToSelection(editor, updatedHref)

      onClose()

      if (type === 'internal' || type === 'default') {
        trackEvent('Link dropdown: Internal link chosen', { context: 'text', fromLatest: type === 'default' })
      } else {
        try {
          const target = isInternalUrl(updatedHref, siteUrl) ? 'internal' : 'external'
          trackEvent('Link dropdown: URL entered', { context: 'text', target })
        } catch {}
      }
    })
  }

  return (
    <Portal>
      <div ref={linkToolbarRef} className="not-inkling-prose fixed z-10000">
        <LinkInput cancel={onClose} href={href} update={onLinkUpdate} />
      </div>
    </Portal>
  )
}
