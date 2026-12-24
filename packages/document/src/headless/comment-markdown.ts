import type { CommentEditorState } from '@kobato/api/floor/lexical/comment-schema'
import type { Transformer } from '@lexical/markdown'
import type { LexicalEditor } from 'lexical'

import { commentEditorStateSchema } from '@kobato/api/floor/lexical/comment-schema'
import { resolveHeadlessDom, withHeadlessDom } from '@kobato/document/html/headless-dom'
import { CODE_FENCE } from '@kobato/document/markdown/code-fence-transformer'
import { downgradeLegacyCommentMath } from '@kobato/document/markdown/comment-legacy-math'
import { COMMENT_EDITOR_NODES } from '@kobato/document/markdown/comment-nodes'
import { COMMENT_MARKDOWN_TRANSFORMERS } from '@kobato/document/markdown/comment-transformers'
import { AUTOLINK_SEPARATOR, INKLING_AUTOLINK_MATCHERS } from '@kobato/document/transforms/autolink'
import { createHeadlessEditor } from '@lexical/headless'
import { $createLinkNode, $isAutoLinkNode, registerAutoLink } from '@lexical/link'
import { $convertFromMarkdownString, $convertToMarkdownString } from '@lexical/markdown'
import { $getRoot, $isElementNode } from 'lexical'

const COMMENT_PROFILE_TRANSFORMERS: Transformer[] = [CODE_FENCE, ...COMMENT_MARKDOWN_TRANSFORMERS]

function createCommentProfileEditor() {
  return createHeadlessEditor({
    nodes: COMMENT_EDITOR_NODES,
    onError(error) {
      throw error
    },
  })
}

function $convertAutoLinksToLinks(): void {
  const stack = [...$getRoot().getChildren()]
  while (stack.length > 0) {
    const node = stack.pop()!
    if ($isAutoLinkNode(node)) {
      const link = $createLinkNode(node.getURL())
      link.append(...node.getChildren())
      node.replace(link)
      continue
    }
    if ($isElementNode(node)) {
      stack.push(...node.getChildren())
    }
  }
}

function importCommentMarkdown(editor: LexicalEditor, markdown: string): void {
  const unregister = registerAutoLink(editor, {
    changeHandlers: [],
    excludeParents: [],
    matchers: INKLING_AUTOLINK_MATCHERS,
    separatorRegex: AUTOLINK_SEPARATOR,
  })
  try {
    editor.update(
      () => {
        $convertFromMarkdownString(markdown, COMMENT_PROFILE_TRANSFORMERS)
      },
      { discrete: true },
    )
    editor.update($convertAutoLinksToLinks, { discrete: true })
  } finally {
    unregister()
  }
}

export async function markdownToCommentState(markdown: string): Promise<CommentEditorState> {
  const dom = await resolveHeadlessDom()
  return withHeadlessDom(dom.window, () => {
    const editor = createCommentProfileEditor()
    importCommentMarkdown(editor, markdown)

    return commentEditorStateSchema.parse(editor.getEditorState().toJSON())
  })
}

export function commentStateToMarkdown(state: CommentEditorState): string {
  const editor = createCommentProfileEditor()
  editor.setEditorState(editor.parseEditorState(downgradeLegacyCommentMath(state)))
  return editor.getEditorState().read(() => {
    return $convertToMarkdownString(COMMENT_PROFILE_TRANSFORMERS)
  })
}
