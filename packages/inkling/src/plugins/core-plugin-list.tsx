import type { HiddenFormat } from '@kobato/inkling/plugins/behaviour/format-toolbar'
import type { ExternalControlAPI } from '@kobato/inkling/plugins/ExternalControlPlugin'
import type { InklingNestedEditorPluginProps } from '@kobato/inkling/plugins/InklingNestedEditorPlugin'
import type { Transformer } from '@lexical/markdown'
import type { HistoryState } from '@lexical/react/LexicalHistoryPlugin'
import type { EditorState } from 'lexical'

import { type ReactElement, type RefObject, type ReactNode, Fragment } from 'react'

export interface CorePluginScope {
  contentEditableRef: (element: HTMLDivElement | null) => void
  contentEditableClassName: string
  readOnly: boolean
  placeholder: ReactElement

  onEditorChange: (editorState: EditorState) => void
  historyState: HistoryState
  isCollabActive: boolean
  containerElem: RefObject<HTMLElement | null>
  cursorDidExitAtTop?: () => void
  isNested: boolean
  alignment?: boolean
  focusMode?: boolean
  markdownTransformers?: readonly Transformer[]
  floatingAnchorElem: HTMLDivElement | null
  hiddenFormats: HiddenFormat[]
  isSnippetsEnabled: boolean
  registerAPI?: (api: ExternalControlAPI | null) => void
  isDragReorderEnabled: boolean
  nestedEditorProtocol?: InklingNestedEditorPluginProps
  onBlur?: () => void
  onFocus?: () => void
  isTKEnabled?: boolean
}

export interface CorePluginEntry {
  key: string
  when?: (scope: CorePluginScope) => boolean
  render: (scope: CorePluginScope) => ReactNode
}

export const CorePluginList = ({ scope, plugins }: { scope: CorePluginScope; plugins: readonly CorePluginEntry[] }) => {
  return (
    <>
      {plugins.map(({ key, when, render }) =>
        when && !when(scope) ? null : <Fragment key={key}>{render(scope)}</Fragment>,
      )}
    </>
  )
}
