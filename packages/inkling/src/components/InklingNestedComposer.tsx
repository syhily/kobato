import type { InitialEditorStateType } from 'lexical'

import { useCollaborationContext } from '@lexical/react/LexicalCollaborationContext'
import { LexicalNestedComposer, type LexicalNestedComposerProps } from '@lexical/react/LexicalNestedComposer'
import { lazy, Suspense, useContext } from 'react'

import InklingCollaborationContext from '../context/InklingCollaborationContext'
import {
  useWordCountCallback,
  useWordCountLanguage,
  useWordCountSelectionCallback,
} from '../hooks/useWordCountCallback'
import ReplacementStringsPlugin from '../plugins/ReplacementStringsPlugin'
import WordCountPlugin from '../plugins/WordCountPlugin'

const LazyNestedCollaborationPlugin = lazy(() =>
  import('./InklingCollaborationPlugin').then((module) => ({
    default: module.NestedInklingCollaborationPlugin,
  })),
)
export interface InklingNestedComposerProps extends Pick<
  LexicalNestedComposerProps,
  'initialEditor' | 'initialTheme' | 'skipCollabChecks' | 'skipEditableListener' | 'children'
> {
  initialEditorState?: InitialEditorStateType
}

const InklingNestedComposer = ({
  initialEditor,
  initialEditorState,
  initialTheme,
  skipCollabChecks,
  skipEditableListener,
  children,
}: InklingNestedComposerProps) => {
  const { isCollabActive } = useCollaborationContext()
  const { createWebsocketProvider } = useContext(InklingCollaborationContext)

  const wordCountOnChange = useWordCountCallback()
  const wordCountOnSelectionChange = useWordCountSelectionCallback()
  const wordCountLanguage = useWordCountLanguage()

  return (
    <LexicalNestedComposer
      initialEditor={initialEditor}
      initialTheme={initialTheme}
      skipCollabChecks={skipCollabChecks}
      skipEditableListener={skipEditableListener}
    >
      {isCollabActive ? (
        <Suspense fallback={null}>
          <LazyNestedCollaborationPlugin
            id={initialEditor.getKey()}
            initialEditorState={initialEditorState}
            providerFactory={createWebsocketProvider}
          />
        </Suspense>
      ) : null}
      {wordCountOnChange || wordCountOnSelectionChange ? (
        <WordCountPlugin
          language={wordCountLanguage ?? undefined}
          onChange={wordCountOnChange ?? undefined}
          onSelectionChange={wordCountOnSelectionChange ?? undefined}
        />
      ) : null}
      <ReplacementStringsPlugin />
      {children}
    </LexicalNestedComposer>
  )
}

export default InklingNestedComposer
