import { commentReplySchema } from '@kobato/api/contracts/public/comments'
import { HONEYPOT_INVALID_MESSAGE, HONEYPOT_MAX_LENGTH } from '@kobato/api/contracts/public/honeypot'
import { newsletterSubscribeSchema } from '@kobato/api/contracts/public/newsletter'
import { describe, expect, it } from 'vitest'

const reply = { page_key: '/post/hello', name: 'Ada', email: 'ada@example.com', body: 'hello' }

describe('honeypot fields', () => {
  it('defaults its named field to empty and rejects a filled value', () => {
    expect(newsletterSubscribeSchema.parse({ email: 'reader@example.com' }).subtitle).toBe('')
    const rejection = newsletterSubscribeSchema.safeParse({ email: 'reader@example.com', subtitle: 'spam' })
    expect(rejection.success).toBe(false)
    if (!rejection.success) {
      expect(rejection.error.issues).toEqual([
        expect.objectContaining({ path: ['subtitle'], message: HONEYPOT_INVALID_MESSAGE }),
      ])
    }
  })

  it('shares the honeypot length cap across schemas', () => {
    expect(commentReplySchema.validate({ ...reply, subtitle: 'x'.repeat(HONEYPOT_MAX_LENGTH) })).toBe(false)
    const tooLong = commentReplySchema.safeParse({ ...reply, subtitle: 'x'.repeat(HONEYPOT_MAX_LENGTH + 1) })
    expect(tooLong.success).toBe(false)
    if (!tooLong.success) {
      expect(tooLong.error.issues).toEqual(
        expect.arrayContaining([expect.objectContaining({ path: ['subtitle'], code: 'too_big' })]),
      )
    }
  })
})
