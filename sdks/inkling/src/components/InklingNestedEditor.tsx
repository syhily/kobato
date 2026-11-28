import type { EditorThemeClasses, InitialEditorStateType, LexicalEditor } from 'lexical'

import InklingComposableEditor from '@kobato/inkling-internal/components/InklingComposableEditor'
import InklingNestedComposer from '@kobato/inkling-internal/components/InklingNestedComposer'
import InklingUiPrefsContext from '@kobato/inkling-internal/context/InklingUiPrefsContext'
import { BASIC_TRANSFORMERS, MINIMAL_TRANSFORMERS } from '@kobato/inkling-internal/markdown/transformers-core'
import BASIC_NODES from '@kobato/inkling-internal/nodes/BasicNodes'
import MINIMAL_NODES from '@kobato/inkling-internal/nodes/MinimalNodes'
import { type HiddenFormat } from '@kobato/inkling-internal/plugins/behaviour/format-toolbar'
import { CARDLESS_CORE_PLUGINS } from '@kobato/inkling-internal/plugins/cardless-core-plugins'
import InklingNestedEditorPlugin, {
  type FocusNextTarget,
} from '@kobato/inkling-internal/plugins/InklingNestedEditorPlugin'
import RestrictContentPlugin from '@kobato/inkling-internal/plugins/RestrictContentPlugin'
import { type ReactNode, lazy, Suspense, useContext } from 'react'

const LazyEmojiPickerPlugin = lazy(() => import('@kobato/inkling-internal/plugins/EmojiPickerPlugin'))
const Placeholder = ({ text = 'Type here', className = '' }) => {
  return (
    <div className={`placeholder not-inkling-prose pointer-events-none h-0 cursor-text overflow-visible`}>
      <div className={`xs:overflow-visible line-clamp-1 translate-y-[-100%] ${className}`}>{text}</div>
    </div>
  )
}

interface InklingNestedEditorProps {
  initialEditor: LexicalEditor
  initialEditorState?: InitialEditorStateType
  initialTheme?: EditorThemeClasses
  nodes?: 'basic' | 'minimal'
  placeholderText?: string
  textClassName?: string
  placeholderClassName?: string
  autoFocus?: boolean
  focusNext?: FocusNextTarget | null
  singleParagraph?: boolean
  hasSettingsPanel?: boolean
  defaultInklingEnterBehaviour?: boolean
  hiddenFormats?: HiddenFormat[]
  useDefaultClasses?: boolean
  dataTestId?: string
  children?: ReactNode
}

const InklingNestedEditor = ({
  initialEditor,
  initialEditorState,
  initialTheme,
  nodes = 'basic',
  placeholderText = '',
  textClassName = '',
  placeholderClassName = '',
  autoFocus = false,
  focusNext = null,
  singleParagraph = false,
  hasSettingsPanel = false,
  defaultInklingEnterBehaviour = false,
  hiddenFormats = [],
  useDefaultClasses = true,
  dataTestId,
  children,
}: InklingNestedEditorProps) => {
  const initialNodes = nodes === 'minimal' ? MINIMAL_NODES : BASIC_NODES
  const markdownTransformers = nodes === 'minimal' ? MINIMAL_TRANSFORMERS : BASIC_TRANSFORMERS
  const { isEmojiEnabled } = useContext(InklingUiPrefsContext)

  return (
    <InklingNestedComposer
      initialEditor={initialEditor}
      initialEditorState={initialEditorState}
      // oxlint-disable-next-line typescript/no-deprecated
      initialNodes={initialNodes}
      initialTheme={initialTheme}
    >
      <InklingComposableEditor
        className={textClassName}
        corePlugins={CARDLESS_CORE_PLUGINS}
        dataTestId={dataTestId}
        hiddenFormats={hiddenFormats}
        inheritStyles={true}
        isDragEnabled={false}
        markdownTransformers={markdownTransformers}
        placeholder={<Placeholder className={placeholderClassName} text={placeholderText} />}
        useDefaultClasses={useDefaultClasses}
      >
        {singleParagraph && <RestrictContentPlugin paragraphs={1} />}

        {children}

        <InklingNestedEditorPlugin
          autoFocus={autoFocus}
          defaultInklingEnterBehaviour={defaultInklingEnterBehaviour}
          focusNext={focusNext}
          hasSettingsPanel={hasSettingsPanel}
        />

        {isEmojiEnabled !== false && (
          <Suspense fallback={null}>
            <LazyEmojiPickerPlugin />
          </Suspense>
        )}
      </InklingComposableEditor>
    </InklingNestedComposer>
  )
}

export default InklingNestedEditor
