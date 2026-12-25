import type { prerenderLexicalEditorState } from '@kobato/server/infra/lexical/lexical-prerender'

import { makeCommentBody } from '@kobato/api/tests/utils/catalog'
import { canonicalizeCommentBody } from '@kobato/server/domains/engagement/comments/canonicalize'
import { MAX_COMMENT_LENGTH } from '@kobato/server/domains/engagement/comments/policy'
import { describe, expect, it, vi } from 'vitest'

type PrerenderFn = typeof prerenderLexicalEditorState

describe('comments/services/canonicalize — pre-render length gate via explicit port', () => {
  it('rejects an over-length state before paying for the prerender', async () => {
    const prerender = vi.fn<PrerenderFn>(async (state) => state)
    await expect(
      canonicalizeCommentBody(makeCommentBody('a'.repeat(MAX_COMMENT_LENGTH + 1)), prerender),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      descriptor: { messageKey: 'comments.error.contentTooLong', params: { max: MAX_COMMENT_LENGTH } },
    })
    expect(prerender).not.toHaveBeenCalled()
  })

  it('lets a body under the cap reach the prerender', async () => {
    const prerender = vi.fn<PrerenderFn>(async (state) => state)
    const result = await canonicalizeCommentBody(makeCommentBody('hello'), prerender)
    expect(prerender).toHaveBeenCalledTimes(1)
    expect(result.content).toContain('hello')
  })
})
