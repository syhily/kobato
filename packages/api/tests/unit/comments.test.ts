import {
  ADMIN_COMMENT_STATUSES,
  COMMENT_TEXT_MATCHES,
  adminCommentEditInput,
  adminCommentsLoadAllInput,
} from '@kobato/api/contracts/admin/comments'
import {
  COMMENT_BODY_MAX_CHARS,
  commentBaseDto,
  commentBodySchema,
  commentEditInputSchema,
  commentGetRawOutputSchema,
  commentListInputSchema,
  commentPreviewInputSchema,
  commentPreviewOutputSchema,
  commentReplySchema,
  commentRidSchema,
  commentUpdateOwnInputSchema,
} from '@kobato/api/contracts/public/comments'
import { makeCommentBody } from '@kobato/api/tests/utils/catalog'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { describe, expect, it } from 'vitest'

const HELLO_BODY = makeCommentBody('Thoughtful comment.')

describe('commentReplySchema anti-spam', () => {
  const base = {
    page_key: '/posts/hello',
    name: 'Reader',
    email: 'reader@example.com',
    body: HELLO_BODY,
    subtitle: '',
  }

  it('accepts a valid payload', async () => {
    const data = await commentReplySchema.parseAsync(base)
    expect(data.body).toEqual(base.body)
    expect(data.subtitle).toBe('')
  })

  it('rejects a filled honeypot field', async () => {
    const rejection = await commentReplySchema.parseAsync({ ...base, subtitle: 'https://spam.example/' }).then(
      () => null,
      (e: unknown) => testFixture<{ issues: Array<{ path: unknown[] }> }>(e).issues,
    )
    expect(rejection!.map((issue) => issue.path)).toContainEqual(['subtitle'])
  })

  it('rejects a body that is not a string', async () => {
    await expect(commentReplySchema.parseAsync({ ...base, body: { root: {} } })).rejects.toBeTruthy()
  })

  it('treats missing subtitle like empty for form submissions', async () => {
    const data = await commentReplySchema.parseAsync({
      page_key: base.page_key,
      name: base.name,
      email: base.email,
      body: base.body,
    })
    expect(data.subtitle).toBe('')
  })
})

describe('commentBodySchema', () => {
  it('bounds every write input, getRaw, and the DTO body to the same string schema', () => {
    expect(commentReplySchema.shape.body).toBe(commentBodySchema)
    expect(commentUpdateOwnInputSchema.shape.body).toBe(commentBodySchema)
    expect(commentEditInputSchema.shape.body).toBe(commentBodySchema)
    expect(adminCommentEditInput.shape.body).toBe(commentBodySchema)
    expect(commentGetRawOutputSchema.shape.body).toBe(commentBodySchema)
    expect(commentBaseDto.shape.body).toBe(commentBodySchema)
  })

  it('accepts markdown up to COMMENT_BODY_MAX_CHARS and rejects one character more', () => {
    expect(commentBodySchema.safeParse('**bold** and `code`').success).toBe(true)
    expect(commentBodySchema.safeParse('a'.repeat(COMMENT_BODY_MAX_CHARS)).success).toBe(true)
    expect(commentBodySchema.safeParse('a'.repeat(COMMENT_BODY_MAX_CHARS + 1)).success).toBe(false)
  })

  it('rejects a serialized Lexical state object — the body is plain text on the wire', () => {
    expect(commentBodySchema.safeParse({ root: { type: 'root', children: [] } }).success).toBe(false)
  })
})

describe('commentPreviewInputSchema / commentPreviewOutputSchema', () => {
  it('accepts a markdown body and answers rendered content', async () => {
    const input = await commentPreviewInputSchema.parseAsync({ body: '**hi**' })
    expect(input).toEqual({ body: '**hi**' })
    const output = await commentPreviewOutputSchema.parseAsync({ content: '<p><strong>hi</strong></p>' })
    expect(output).toEqual({ content: '<p><strong>hi</strong></p>' })
  })

  it('bounds the preview input by the same body schema', () => {
    expect(commentPreviewInputSchema.shape.body).toBe(commentBodySchema)
  })
})

describe('commentRidSchema', () => {
  it('accepts a numeric rid', async () => {
    const data = await commentRidSchema.parseAsync({ rid: '123' })
    expect(data.rid).toBe('123')
  })

  it('rejects a non-numeric rid', async () => {
    await expect(commentRidSchema.parseAsync({ rid: 'abc' })).rejects.toBeTruthy()
  })
})

describe('commentEditInputSchema', () => {
  it('accepts a valid edit payload', async () => {
    const data = await commentEditInputSchema.parseAsync({ rid: '42', body: HELLO_BODY })
    expect(data.rid).toBe('42')
    expect(data.body).toEqual(HELLO_BODY)
  })

  it('rejects an invalid body', async () => {
    await expect(
      commentEditInputSchema.parseAsync({ rid: '42', body: [{ _type: 'block', _key: 'b1' }] }),
    ).rejects.toBeTruthy()
  })

  it('rejects a non-numeric rid like commentRidSchema', async () => {
    await expect(commentEditInputSchema.parseAsync({ rid: 'abc', body: HELLO_BODY })).rejects.toBeTruthy()
  })
})

describe('commentListInputSchema', () => {
  it('accepts a valid page request', async () => {
    const data = await commentListInputSchema.parseAsync({ page_key: '/posts/hello', offset: 0 })
    expect(data).toEqual({ page_key: '/posts/hello', offset: 0 })
  })

  it('rejects a string offset — the procedure contract takes a number, no coercion', async () => {
    await expect(commentListInputSchema.parseAsync({ page_key: '/posts/hello', offset: '10' })).rejects.toBeTruthy()
  })

  it('rejects a missing page_key', async () => {
    await expect(commentListInputSchema.parseAsync({ offset: 0 })).rejects.toBeTruthy()
  })
})

describe('adminCommentsLoadAllInput status/match vocabulary', () => {
  it('exposes the admin status and text-match constants in wire order', () => {
    expect([...ADMIN_COMMENT_STATUSES]).toEqual(['all', 'pending', 'approved', 'deleteRequested'])
    expect([...COMMENT_TEXT_MATCHES]).toEqual(['contains', 'does-not-contain'])
  })

  it('accepts every admin status and rejects unknown ones', async () => {
    for (const status of ADMIN_COMMENT_STATUSES) {
      const data = await adminCommentsLoadAllInput.parseAsync({ offset: 0, limit: 20, status })
      expect(data.status).toBe(status)
    }
    await expect(adminCommentsLoadAllInput.parseAsync({ offset: 0, limit: 20, status: 'banned' })).rejects.toBeTruthy()
  })

  it('accepts every text match and rejects unknown ones', async () => {
    for (const match of COMMENT_TEXT_MATCHES) {
      const data = await adminCommentsLoadAllInput.parseAsync({ offset: 0, limit: 20, match })
      expect(data.match).toBe(match)
    }
    await expect(adminCommentsLoadAllInput.parseAsync({ offset: 0, limit: 20, match: 'equals' })).rejects.toBeTruthy()
  })
})
