import type { CommentEditorState } from '@kobato/api/floor/lexical/comment-schema'

import {
  commentEditorStateSchema,
  commentEditorStateTextLength,
  isCommentEditorStateBlank,
} from '@kobato/api/floor/lexical/comment-schema'
import { visitLexicalNodes } from '@kobato/api/floor/lexical/walk'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { lexicalStateToPlainText, markdownToCommentState } from '@kobato/document/headless'
import { SERVER_FILLED_NODE_FIELDS } from '@kobato/document/headless/artifacts'
import { decideContentLengthGate } from '@kobato/server/domains/comments/services/policy'
import { descriptorFor } from '@kobato/server/infra/http/error-descriptor'
import { DomainError } from '@kobato/server/infra/http/errors'
import { prerenderLexicalEditorState } from '@kobato/server/infra/lexical/lexical-prerender'
import { computeCommentContentProjection } from '@kobato/server/infra/lexical/lexical-projection'
import { z } from 'zod'

const COMMENT_MAX_BLOCKS = 200
const COMMENT_MAX_HTTP_URLS = 3

async function parseCommentMarkdown(markdown: string): Promise<CommentEditorState> {
  try {
    return await markdownToCommentState(markdown)
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new DomainError('BAD_REQUEST', descriptorFor('comments.error.bodyInvalid'))
    }
    throw error
  }
}

async function renderCommentContent(markdown: string): Promise<string> {
  const parsed = await parseCommentMarkdown(markdown)

  if (parsed.root.children.length > COMMENT_MAX_BLOCKS) {
    throw new DomainError('BAD_REQUEST', descriptorFor('comments.error.tooLongRetry'))
  }
  if (isCommentEditorStateBlank(parsed)) {
    throw new DomainError('BAD_REQUEST', descriptorFor('comments.error.empty'))
  }
  if (countLinks(parsed) > COMMENT_MAX_HTTP_URLS) {
    throw new DomainError('BAD_REQUEST', descriptorFor('comments.error.tooManyLinks', { max: COMMENT_MAX_HTTP_URLS }))
  }

  const lengthFailure = decideContentLengthGate(commentEditorStateTextLength(parsed))
  if (lengthFailure !== null) {
    throw new DomainError(lengthFailure.code, lengthFailure.descriptor)
  }

  stripServerFilledFields(parsed)

  const body = await prerenderLexicalEditorState(parsed)
  const revalidated = commentEditorStateSchema.safeParse(body)
  if (!revalidated.success) {
    throw new DomainError('BAD_REQUEST', descriptorFor('comments.error.prerenderInvalid'))
  }

  try {
    return await computeCommentContentProjection(revalidated.data)
  } catch {
    return lexicalStateToPlainText(revalidated.data)
  }
}

export async function canonicalizeCommentBody(markdown: string): Promise<{ body: string; content: string }> {
  const content = await renderCommentContent(markdown)
  return { body: markdown, content }
}

export async function previewCommentContent(markdown: string): Promise<string> {
  return renderCommentContent(markdown)
}

function stripServerFilledFields(state: CommentEditorState): void {
  visitLexicalNodes(state, (node) => {
    const keys = SERVER_FILLED_NODE_FIELDS[node.type]
    if (keys === undefined) {
      return
    }
    const record = unsafeCast<Record<string, unknown>>(node)
    for (const key of keys) {
      record[key] = ''
    }
  })
}

function countLinks(state: CommentEditorState): number {
  let total = 0
  visitLexicalNodes(state, (node) => {
    if (node.type !== 'link' && node.type !== 'autolink') {
      return
    }
    const url = unsafeCast<Record<string, unknown>>(node).url
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      total += 1
    }
  })
  return total
}
