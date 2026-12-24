import type { EditorThemeClasses, InitialEditorStateType, LexicalEditor } from 'lexical'

import { BASIC_TRANSFORMERS, MINIMAL_TRANSFORMERS } from '@kobato/document/markdown/transformers-core'
import InklingComposableEditor from '@kobato/inkling/components/InklingComposableEditor'
import InklingNestedComposer from '@kobato/inkling/components/InklingNestedComposer'
import { type HiddenFormat } from '@kobato/inkling/plugins/behaviour/format-toolbar'
import { type FocusNextTarget } from '@kobato/inkling/plugins/InklingNestedEditorPlugin'
import { NESTED_CORE_PLUGINS } from '@kobato/inkling/plugins/nested-core-plugins'
import RestrictContentPlugin from '@kobato/inkling/plugins/RestrictContentPlugin'
import { type ReactNode } from 'react'

const Placeholder = ({ text = 'Type here', className = '' }) => {
  return (
    <div className={`placeholder not-inkling-prose pointer-events-none h-0 cursor-text overflow-visible`}>
      <div className={`line-clamp-1 -translate-y-full xs:overflow-visible ${className}`}>{text}</div>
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
  focusOnMount?: boolean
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
  focusOnMount = false,
  focusNext = null,
  singleParagraph = false,
  hasSettingsPanel = false,
  defaultInklingEnterBehaviour = false,
  hiddenFormats = [],
  useDefaultClasses = true,
  dataTestId,
  children,
}: InklingNestedEditorProps) => {
  const markdownTransformers = nodes === 'minimal' ? MINIMAL_TRANSFORMERS : BASIC_TRANSFORMERS

  return (
    <InklingNestedComposer
      initialEditor={initialEditor}
      initialEditorState={initialEditorState}
      initialTheme={initialTheme}
    >
      <InklingComposableEditor
        className={textClassName}
        corePlugins={NESTED_CORE_PLUGINS}
        dataTestId={dataTestId}
        hiddenFormats={hiddenFormats}
        inheritStyles={true}
        isDragEnabled={false}
        markdownTransformers={markdownTransformers}
        nestedEditorProtocol={{
          defaultInklingEnterBehaviour,
          focusNext,
          focusOnEdit: focusOnMount,
          hasSettingsPanel,
        }}
        placeholder={<Placeholder className={placeholderClassName} text={placeholderText} />}
        useDefaultClasses={useDefaultClasses}
      >
        {singleParagraph && <RestrictContentPlugin paragraphs={1} />}
        {children}
      </InklingComposableEditor>
    </InklingNestedComposer>
  )
}

export default InklingNestedEditor
