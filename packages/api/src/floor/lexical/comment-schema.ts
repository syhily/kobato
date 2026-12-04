import { normalizeLexicalDialect } from '@kobato/api/floor/lexical/dialect'
import { COMMENT_NODE_TYPES } from '@kobato/api/floor/lexical/node-whitelist'
import {
  boundTreeDepth,
  checkLexicalNodePolicy,
  type LexicalNodePolicy,
  lexicalEditorStateObjectSchema,
} from '@kobato/api/floor/lexical/schema'
import { lexicalNodeTextContent, visitLexicalNodes } from '@kobato/api/floor/lexical/walk'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import z from 'zod'

export const COMMENT_LIST_MAX_DEPTH = 4

const COMMENT_NODE_POLICY: LexicalNodePolicy = {
  allowedTypes: new Set(COMMENT_NODE_TYPES),
  maxListDepth: COMMENT_LIST_MAX_DEPTH,
}

export const commentEditorStateSchema = z.preprocess(
  boundTreeDepth,
  z.preprocess(
    normalizeLexicalDialect,
    z
      .object({ ...lexicalEditorStateObjectSchema.shape })
      .superRefine((state, ctx) => checkLexicalNodePolicy(state, ctx, COMMENT_NODE_POLICY)),
  ),
)

export type CommentEditorState = z.output<typeof commentEditorStateSchema>

export function commentEditorStateTextLength(state: CommentEditorState): number {
  let total = 0
  visitLexicalNodes(state, (node) => {
    const text = unsafeCast<{ text?: unknown }>(node).text
    if (typeof text === 'string') {
      total += text.length
      return
    }
    if (node.type === 'linebreak') {
      total += 1
      return
    }
    const dataset = unsafeCast<{ code?: unknown; tex?: unknown }>(node)
    if (typeof dataset.code === 'string') {
      total += dataset.code.length
    }
    if (typeof dataset.tex === 'string') {
      total += dataset.tex.length
    }
  })
  return total
}

export function isCommentEditorStateBlank(state: CommentEditorState): boolean {
  let blank = true
  visitLexicalNodes(state, (node) => {
    if (!blank) {
      return
    }
    if (lexicalNodeTextContent(node).trim().length > 0) {
      blank = false
      return
    }
    const dataset = unsafeCast<{ code?: unknown; tex?: unknown }>(node)
    if (typeof dataset.code === 'string' && dataset.code.trim().length > 0) {
      blank = false
    }
    if (typeof dataset.tex === 'string' && dataset.tex.trim().length > 0) {
      blank = false
    }
  })
  return blank
}
