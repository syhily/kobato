import type { CorePluginEntry, CorePluginScope } from '@kobato/inkling/plugins/core-plugin-list'
import type { ExternalControlAPI } from '@kobato/inkling/plugins/ExternalControlPlugin'
import type { InklingNestedEditorPluginProps } from '@kobato/inkling/plugins/InklingNestedEditorPlugin'
import type { Transformer } from '@lexical/markdown'
import type { EditorState, SerializedEditorState } from 'lexical'

import { getParentEditor } from '@kobato/document/utils/lexical-internals'
import { EditorPlaceholder } from '@kobato/inkling/components/ui/EditorPlaceholder'
import { useDragDropHandle } from '@kobato/inkling/context/DragDropHandleContext'
import InklingUiPrefsContext from '@kobato/inkling/context/InklingUiPrefsContext'
import { useSharedEditorStateContext } from '@kobato/inkling/context/SharedEditorStateContext'
import { type HiddenFormat } from '@kobato/inkling/plugins/behaviour/format-toolbar'
import { CorePluginList } from '@kobato/inkling/plugins/core-plugin-list'
import { useCollaborationContext } from '@lexical/react/LexicalCollaborationContext'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { type ReactNode, type ReactElement, useCallback, useContext, useRef, useState } from 'react'
export interface InklingComposableEditorProps {
  onChange?: (editorState: SerializedEditorState) => void
  onBlur?: () => void
  onFocus?: () => void
  markdownTransformers?: readonly Transformer[]
  registerAPI?: (api: ExternalControlAPI | null) => void
  cursorDidExitAtTop?: () => void
  children?: ReactNode
  placeholder?: ReactElement
  placeholderText?: string
  className?: string
  contentEditableClassName?: string
  readOnly?: boolean
  isDragEnabled?: boolean
  inheritStyles?: boolean
  isSnippetsEnabled?: boolean
  hiddenFormats?: HiddenFormat[]
  useDefaultClasses?: boolean
  dataTestId?: string
  alignment?: boolean
  focusMode?: boolean
  nestedEditorProtocol?: InklingNestedEditorPluginProps
  corePlugins: readonly CorePluginEntry[]
}

const InklingComposableEditor = ({
  onChange,
  onBlur,
  onFocus,
  markdownTransformers,
  registerAPI,
  cursorDidExitAtTop,
  children,
  placeholder,
  placeholderText,
  className = '',
  contentEditableClassName,
  readOnly = false,
  isDragEnabled = true,
  inheritStyles = false,
  isSnippetsEnabled = true,
  hiddenFormats = [],
  useDefaultClasses = true,
  dataTestId,
  alignment,
  focusMode,
  nestedEditorProtocol,
  corePlugins,
}: InklingComposableEditorProps) => {
  const { historyState, onChange: sharedOnChange } = useSharedEditorStateContext()
  const [editor] = useLexicalComposerContext()
  const { isCollabActive } = useCollaborationContext()
  const { darkMode, isTKEnabled } = useContext(InklingUiPrefsContext)
  const dragDropHandle = useDragDropHandle()

  const parentEditor = getParentEditor(editor)
  const isNested = parentEditor !== null
  const isDragReorderEnabled = isDragEnabled && !readOnly && !isNested

  const _onChange = useCallback(
    (editorState: EditorState) => {
      if (sharedOnChange) {
        const primaryEditorState = (parentEditor || editor).getEditorState()
        const json = primaryEditorState.toJSON()
        sharedOnChange(json)
      }

      if (onChange) {
        const json = editorState.toJSON()
        onChange(json)
      }
    },
    [onChange, sharedOnChange, editor, parentEditor],
  )

  const editorContainerRef = useRef<HTMLElement | null>(null)
  const onWrapperRef = useCallback(
    (wrapperElem: HTMLElement | null) => {
      if (!isNested) {
        editorContainerRef.current = wrapperElem
        dragDropHandle.setState({ containerElement: wrapperElem })
      }
    },
    [isNested, dragDropHandle],
  )

  const [floatingAnchorElem, setFloatingAnchorElem] = useState<HTMLDivElement | null>(null)
  const onContentEditableRef = (_floatingAnchorElem: HTMLDivElement | null) => {
    setFloatingAnchorElem(_floatingAnchorElem)
  }

  const corePluginScope: CorePluginScope = {
    contentEditableRef: onContentEditableRef,
    contentEditableClassName: useDefaultClasses
      ? ['inkling-prose', contentEditableClassName].filter(Boolean).join(' ')
      : (contentEditableClassName ?? ''),
    readOnly,
    placeholder: placeholder || <EditorPlaceholder text={placeholderText} />,
    onEditorChange: _onChange,
    historyState,
    isCollabActive,
    containerElem: editorContainerRef,
    cursorDidExitAtTop,
    isNested,
    alignment,
    focusMode,
    markdownTransformers,
    floatingAnchorElem,
    hiddenFormats,
    isSnippetsEnabled,
    registerAPI,
    isDragReorderEnabled,
    nestedEditorProtocol,
    onBlur,
    onFocus,
    isTKEnabled,
  }

  return (
    <div
      ref={onWrapperRef}
      className={`${useDefaultClasses ? 'inkling-lexical' : ''} ${inheritStyles ? 'inkling-inherit-styles' : ''} ${darkMode ? 'dark' : ''} ${className}`}
      data-inkling-dnd-disabled={!isDragEnabled}
      data-testid={dataTestId}
    >
      <CorePluginList scope={corePluginScope} plugins={corePlugins} />
      {children}
    </div>
  )
}

export default InklingComposableEditor
