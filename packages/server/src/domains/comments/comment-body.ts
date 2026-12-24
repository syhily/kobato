import type { CommentEditorState } from '@kobato/api/floor/lexical/comment-schema'

import { commentEditorStateSchema } from '@kobato/api/floor/lexical/comment-schema'
import { commentStateToMarkdown, lexicalStateToPlainText, markdownToCommentState } from '@kobato/document/headless'

function parseLegacyCommentState(body: string): CommentEditorState | null {
  if (!body.startsWith('{')) {
    return null
  }
  try {
    const result = commentEditorStateSchema.safeParse(JSON.parse(body))
    return result.success ? result.data : null
  } catch {
    return null
  }
}

export function isLegacyCommentState(body: string): boolean {
  return parseLegacyCommentState(body) !== null
}

export function toCommentMarkdown(body: string): string {
  const legacy = parseLegacyCommentState(body)
  return legacy === null ? body : commentStateToMarkdown(legacy)
}

export async function commentPlainText(body: string): Promise<string> {
  return lexicalStateToPlainText(await markdownToCommentState(toCommentMarkdown(body)))
}
