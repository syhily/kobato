import '@kobato/inkling/styles/index.css'
import '@kobato/comments/styles/comment-editor.css'
import type { CommentEditorState } from '@kobato/base/lexical/comment-schema'
import type { InklingLabelsInput } from '@kobato/inkling/labels'

import { EMPTY_COMMENT_EDITOR_STATE, safeValidateCommentEditorState } from '@kobato/base/lexical/comment-schema'
import { COMMENT_EDITOR_NODES } from '@kobato/comments/editor/comment-editor-nodes'
import { downgradeLegacyCommentMath } from '@kobato/comments/editor/comment-legacy-math'
import { COMMENT_MARKDOWN_TRANSFORMERS } from '@kobato/comments/editor/comment-markdown-transformers'
import { blockQuoteAsideCycle } from '@kobato/inkling/block-quote-aside-cycle'
import { CARDLESS_CORE_PLUGINS } from '@kobato/inkling/cardless-core-plugins'
import { registerCodeBlockDecorateFallback } from '@kobato/inkling/decorate-code-block-card'
import InklingHostComposer from '@kobato/inkling/host-composer'
import InklingSurface from '@kobato/inkling/surface'
import { useEditorSurface } from '@kobato/inkling/use-editor-surface'
import { cn } from '@kobato/ui/lib/cn'
import { ListPlugin } from '@lexical/react/LexicalListPlugin'
import { useCallback } from 'react'

registerCodeBlockDecorateFallback()

export interface CommentBodyEditorProps {
  initialBody: CommentEditorState
  bodyKey: string
  onBodyChange: (body: CommentEditorState) => void
  disabled?: boolean
  className?: string
  labels?: InklingLabelsInput
}

function safeInitialState(body: CommentEditorState): CommentEditorState {
  const result = safeValidateCommentEditorState(body)
  return result.ok ? downgradeLegacyCommentMath(result.state) : EMPTY_COMMENT_EDITOR_STATE
}

export function CommentBodyEditor({
  initialBody,
  bodyKey,
  onBodyChange,
  disabled,
  className,
  labels,
}: CommentBodyEditorProps) {
  const { editorInstance, registerAPI, mountedInitialState, handleChange } = useEditorSurface({
    initialBody,
    bodyKey,
    onBodyChange,
    prepareSeed: safeInitialState,
  })

  const focusEditor = useCallback(() => {
    if (disabled === true) {
      return
    }
    const root = editorInstance?.getRootElement()
    if (root && !root.contains(document.activeElement)) {
      editorInstance?.focus()
    }
  }, [disabled, editorInstance])

  return (
    <div
      className={cn(
        'kobato-comment-editor group/comment-editor',
        'rounded-md border border-line bg-transparent',
        'focus-within:border-brand focus-within:ring-1 focus-within:ring-brand/40',
        className,
      )}
      onClick={focusEditor}
      onKeyDownCapture={blockQuoteAsideCycle}
    >
      <InklingHostComposer
        nodes={COMMENT_EDITOR_NODES}
        initialEditorState={mountedInitialState}
        labels={labels}
        isEmojiEnabled={false}
        codeEditor="plain"
      >
        <InklingSurface
          readOnly={disabled === true}
          onChange={handleChange}
          registerAPI={registerAPI}
          placeholder={<></>}
          contentEditableClassName="typeset typeset-comment"
          markdownTransformers={COMMENT_MARKDOWN_TRANSFORMERS}
          corePlugins={CARDLESS_CORE_PLUGINS}
          isSnippetsEnabled={false}
          isDragEnabled={false}
        >
          <ListPlugin />
        </InklingSurface>
      </InklingHostComposer>
    </div>
  )
}
