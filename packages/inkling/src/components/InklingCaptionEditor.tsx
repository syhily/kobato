import { MINIMAL_TRANSFORMERS } from '@kobato/document/markdown/transformers-core'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import {
  mergeRegister,
  BLUR_COMMAND,
  COMMAND_PRIORITY_LOW,
  FOCUS_COMMAND,
  type InitialEditorStateType,
  type LexicalEditor,
} from 'lexical'
import { useContext, useEffect } from 'react'

import CardContext from '../context/CardContext'
import { useCardIsSelected } from '../context/CardSelectionStoreContext'
import {
  registerCaptionArrowHandoff,
  registerCaptionTypeToFocus,
  registerNestedEnterHandoff,
} from '../plugins/behaviour/nested-editor-protocol'
import { NESTED_CORE_PLUGINS } from '../plugins/nested-core-plugins'
import RestrictContentPlugin from '../plugins/RestrictContentPlugin'
import InklingComposableEditor from './InklingComposableEditor'
import InklingNestedComposer from './InklingNestedComposer'

const Placeholder = ({ text = 'Type here' }) => {
  return (
    <div className="pointer-events-none absolute top-0 left-0 m-0! min-w-full cursor-text font-sans text-sm leading-6 font-normal tracking-wide text-grey-500 dark:text-grey-800">
      {text}
    </div>
  )
}

function CaptionPlugin({ parentEditor }: { parentEditor: LexicalEditor }) {
  const [editor] = useLexicalComposerContext()
  const { setCaptionHasFocus, captionHasFocus, nodeKey } = useContext(CardContext)
  const isSelected = useCardIsSelected(nodeKey)

  useEffect(() => {
    return registerCaptionTypeToFocus(editor, {
      isSelected: () => isSelected,
      hasFocus: () => captionHasFocus,
    })
  }, [editor, isSelected, captionHasFocus])

  useEffect(() => {
    return mergeRegister(
      editor.registerCommand(
        FOCUS_COMMAND,
        () => {
          setCaptionHasFocus(true)
          return false
        },
        COMMAND_PRIORITY_LOW,
      ),
      editor.registerCommand(
        BLUR_COMMAND,
        () => {
          setCaptionHasFocus(false)
          return false
        },
        COMMAND_PRIORITY_LOW,
      ),
      registerNestedEnterHandoff(editor, parentEditor),

      registerCaptionArrowHandoff(editor, parentEditor),
    )
  }, [editor, setCaptionHasFocus, parentEditor])

  return null
}

interface InklingCaptionEditorProps {
  paragraphs?: number
  captionEditor: LexicalEditor
  captionEditorInitialState?: InitialEditorStateType
  placeholderText?: string
  className?: string
}

const InklingCaptionEditor = ({
  paragraphs = 1,
  captionEditor,
  captionEditorInitialState,
  placeholderText,
  className = 'inkling-lexical-caption',
}: InklingCaptionEditorProps) => {
  const [parentEditor] = useLexicalComposerContext()

  return (
    <InklingNestedComposer initialEditor={captionEditor} initialEditorState={captionEditorInitialState}>
      <InklingComposableEditor
        className={className}
        corePlugins={NESTED_CORE_PLUGINS}
        markdownTransformers={MINIMAL_TRANSFORMERS}
        placeholder={<Placeholder text={placeholderText} />}
      >
        <CaptionPlugin parentEditor={parentEditor} />
        <RestrictContentPlugin paragraphs={paragraphs} />
      </InklingComposableEditor>
    </InklingNestedComposer>
  )
}

export default InklingCaptionEditor
