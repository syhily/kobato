import type { LexicalEditor } from 'lexical'

import { registerDefaultTransforms } from '@kobato/document/transforms/default-transforms'
import { useCardPickerStore } from '@kobato/inkling/context/CardPickerStoreContext'
import { useCardSelectionStore } from '@kobato/inkling/context/CardSelectionStoreContext'
import { getModifierState } from '@kobato/inkling/plugins/behaviour/clipboard-protocol'
import { registerCardCommands } from '@kobato/inkling/plugins/behaviour/register-card-commands'
import { registerCardSelection } from '@kobato/inkling/plugins/behaviour/register-card-selection'
import { registerClickAndCut } from '@kobato/inkling/plugins/behaviour/register-click-and-cut'
import { registerKeyboardNavigation } from '@kobato/inkling/plugins/behaviour/register-keyboard-navigation'
import { registerLinkMatching } from '@kobato/inkling/plugins/behaviour/register-link-matching'
import { registerMouseEvents } from '@kobato/inkling/plugins/behaviour/register-mouse-events'
import { registerPasteHandler } from '@kobato/inkling/plugins/behaviour/register-paste-handler'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { mergeRegister } from '@lexical/utils'
import { type RefObject, useEffect, useMemo } from 'react'
interface InklingBehaviourPluginProps {
  containerElem?: RefObject<HTMLElement | null>
  cursorDidExitAtTop?: () => void
  isNested?: boolean
  alignment?: boolean
}

function useInklingBehaviour({
  editor,
  containerElem,
  cursorDidExitAtTop,
  isNested,
  alignment,
}: {
  editor: LexicalEditor
  containerElem: RefObject<HTMLElement | null>
  cursorDidExitAtTop?: () => void
  isNested?: boolean
  alignment?: boolean
}) {
  const cardSelectionStore = useCardSelectionStore()
  const cardPickerStore = useCardPickerStore()

  const isShiftPressed = getModifierState(editor)

  useEffect(() => {
    return registerMouseEvents(editor, { containerElem, isNested })
  }, [editor, containerElem, isNested])

  useEffect(() => {
    return mergeRegister(
      registerCardSelection(editor, {
        store: cardSelectionStore,
        isNested,
      }),
      registerCardCommands(editor, {
        store: cardSelectionStore,
        pickerStore: cardPickerStore,
      }),
      registerKeyboardNavigation(editor, {
        store: cardSelectionStore,
        isNested,
        cursorDidExitAtTop,
      }),
      registerPasteHandler(editor, { isNested }),
      registerLinkMatching(editor, { isShiftPressed }),
      registerClickAndCut(editor),
    )
  }, [editor, cardSelectionStore, cardPickerStore, isNested, cursorDidExitAtTop, isShiftPressed])

  useEffect(() => {
    return registerDefaultTransforms(editor, { alignment: alignment ? 'keep' : 'strip' })
  }, [editor, alignment])

  return null
}

export default function InklingBehaviourPlugin({
  containerElem,
  cursorDidExitAtTop,
  isNested,
  alignment,
}: InklingBehaviourPluginProps) {
  const [editor] = useLexicalComposerContext()

  const fallbackRef = useMemo<RefObject<HTMLElement | null>>(
    () => ({
      get current() {
        return editor.getRootElement()
      },
    }),
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  return useInklingBehaviour({
    editor,
    containerElem: containerElem ?? fallbackRef,
    cursorDidExitAtTop,
    isNested,
    alignment,
  })
}
