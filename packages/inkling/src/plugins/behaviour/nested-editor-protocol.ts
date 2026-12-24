import {
  $createNodeSelection,
  $getSelection,
  $setSelection,
  BLUR_COMMAND,
  COMMAND_PRIORITY_HIGH,
  COMMAND_PRIORITY_LOW,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_UP_COMMAND,
  KEY_ENTER_COMMAND,
  mergeRegister,
  type LexicalCommand,
  type LexicalEditor,
  type NodeKey,
} from 'lexical'

export type NestedEditorProvenance = 'nested-editor' | 'caption-editor'

const PROVENANCE_KEYS = {
  'nested-editor': '_fromNested',
  'caption-editor': '_fromCaptionEditor',
} as const

export function markEventFromNested(event: KeyboardEvent): KeyboardEvent {
  Reflect.set(event, '_fromNested', true)
  return event
}

export function markEventFromCaptionEditor(event: KeyboardEvent): KeyboardEvent {
  Reflect.set(event, '_fromCaptionEditor', true)
  return event
}

export function getEventProvenance(event: KeyboardEvent | null | undefined): NestedEditorProvenance | null {
  if (!event) {
    return null
  }
  for (const provenance of ['nested-editor', 'caption-editor'] as const) {
    const flag: unknown = Reflect.get(event, PROVENANCE_KEYS[provenance])
    if (flag === true) {
      return provenance
    }
  }
  return null
}

const TYPEAHEAD_MENU_ID = 'typeahead-menu'

export function isTypeaheadMenuOpen(): boolean {
  return typeof document !== 'undefined' && document.getElementById(TYPEAHEAD_MENU_ID) !== null
}

export function registerNestedEnterHandoff(
  editor: LexicalEditor,
  parentEditor: LexicalEditor | (() => LexicalEditor | null),
): () => void {
  return editor.registerCommand(
    KEY_ENTER_COMMAND,
    (event) => {
      if (isTypeaheadMenuOpen()) {
        return false
      }

      if (event?.shiftKey) {
        return false
      }

      if (!event) {
        return false
      }
      const parent = typeof parentEditor === 'function' ? parentEditor() : parentEditor
      if (!parent) {
        return false
      }

      parent.dispatchCommand(KEY_ENTER_COMMAND, markEventFromNested(event))

      return true
    },
    COMMAND_PRIORITY_LOW,
  )
}

export function registerCaptionArrowHandoff(editor: LexicalEditor, parentEditor: LexicalEditor): () => void {
  const registerArrowHandoff = (command: LexicalCommand<KeyboardEvent>) =>
    editor.registerCommand(
      command,
      (event) => {
        if (isTypeaheadMenuOpen()) {
          return false
        }
        parentEditor.dispatchCommand(command, markEventFromCaptionEditor(event))
        return true
      },
      COMMAND_PRIORITY_HIGH,
    )

  return mergeRegister(registerArrowHandoff(KEY_ARROW_UP_COMMAND), registerArrowHandoff(KEY_ARROW_DOWN_COMMAND))
}

export function registerNestedBlurCardReselect(
  editor: LexicalEditor,
  {
    parentCardNodeKey,
    hasSettingsPanel,
    parentEditor,
  }: {
    parentCardNodeKey: NodeKey | undefined
    hasSettingsPanel: boolean
    parentEditor: () => LexicalEditor | null
  },
): () => void {
  return editor.registerCommand(
    BLUR_COMMAND,
    () => {
      const parent = parentEditor()

      if (hasSettingsPanel && parent) {
        parent.getEditorState().read(() => {
          parent.update(
            () => {
              if (!$getSelection()) {
                const selection = $createNodeSelection()
                if (parentCardNodeKey) {
                  selection.add(parentCardNodeKey)
                }
                $setSelection(selection)
              }
            },
            { tag: 'history-merge' },
          )
        })

        return true
      }

      return false
    },
    COMMAND_PRIORITY_LOW,
  )
}

export function registerCaptionTypeToFocus(
  editor: LexicalEditor,
  { isSelected, hasFocus }: { isSelected: () => boolean; hasFocus: () => boolean },
): () => void {
  const handleKeyDown = (event: KeyboardEvent) => {
    if (!isSelected()) {
      return
    }

    const target = event.target
    if (target instanceof Element && target.matches('input, textarea')) {
      return
    }

    if (!hasFocus() && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      editor.focus()
    }
  }
  document.addEventListener('keydown', handleKeyDown)
  return () => {
    document.removeEventListener('keydown', handleKeyDown)
  }
}
