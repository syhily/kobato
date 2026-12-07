import { getParentEditor } from '@kobato/document/utils/lexical-internals'
import CardContext from '@kobato/inkling/context/CardContext'
import { useCardIsEditing } from '@kobato/inkling/context/CardSelectionStoreContext'
import { focusEditorRoot } from '@kobato/inkling/plugins/behaviour/card-adjacency'
import {
  isTypeaheadMenuOpen,
  markEventFromNested,
  registerNestedBlurCardReselect,
  registerNestedEnterHandoff,
} from '@kobato/inkling/plugins/behaviour/nested-editor-protocol'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { mergeRegister, COMMAND_PRIORITY_LOW, KEY_ENTER_COMMAND } from 'lexical'
import { useContext, useEffect, useLayoutEffect, useState } from 'react'
export type FocusNextTarget = { focus: (fn: () => void) => void; getRootElement: () => HTMLElement | null }

export interface InklingNestedEditorPluginProps {
  focusOnEdit?: boolean
  focusNext?: FocusNextTarget | null
  hasSettingsPanel?: boolean
  defaultInklingEnterBehaviour?: boolean
}

function InklingNestedEditorPlugin({
  focusOnEdit,
  focusNext,
  hasSettingsPanel,

  defaultInklingEnterBehaviour = false,
}: InklingNestedEditorPluginProps) {
  const [editor] = useLexicalComposerContext()
  const { nodeKey: parentCardNodeKey } = useContext(CardContext)
  const isParentCardEditing = useCardIsEditing(parentCardNodeKey)

  const [shouldFocus, setShouldFocus] = useState(focusOnEdit)

  useLayoutEffect(() => {
    if (parentCardNodeKey !== undefined) {
      editor.setEditable(isParentCardEditing)
    }
  }, [editor, isParentCardEditing, parentCardNodeKey])

  useEffect(() => {
    if (!isParentCardEditing) {
      return
    }

    if (shouldFocus) {
      editor.focus(() => {
        focusEditorRoot(editor)
      })
    }
  }, [shouldFocus, editor, isParentCardEditing])

  useEffect(() => {
    return mergeRegister(
      editor.registerEditableListener((isEditable) => {
        if (!focusOnEdit) {
          return
        }

        if (isEditable) {
          setShouldFocus(true)
        } else {
          setShouldFocus(false)
        }
      }),
      editor.registerCommand(
        KEY_ENTER_COMMAND,
        (event) => {
          const parentEditor = getParentEditor(editor)

          if (isTypeaheadMenuOpen()) {
            return false
          }

          if (event && (event.metaKey || event.ctrlKey)) {
            if (!parentEditor) {
              return true
            }
            parentEditor.dispatchCommand(KEY_ENTER_COMMAND, markEventFromNested(event))
            return true
          }

          if (focusNext && !event?.shiftKey) {
            event?.preventDefault()
            focusNext.focus(() => {
              focusNext.getRootElement()?.focus({ preventScroll: true })
            })
            return true
          }

          return false
        },
        COMMAND_PRIORITY_LOW,
      ),
      ...(defaultInklingEnterBehaviour ? [registerNestedEnterHandoff(editor, () => getParentEditor(editor))] : []),

      registerNestedBlurCardReselect(editor, {
        parentCardNodeKey,
        hasSettingsPanel: !!hasSettingsPanel,
        parentEditor: () => getParentEditor(editor),
      }),
    )
  }, [editor, focusOnEdit, focusNext, parentCardNodeKey, hasSettingsPanel, defaultInklingEnterBehaviour])

  return null
}

export default InklingNestedEditorPlugin
