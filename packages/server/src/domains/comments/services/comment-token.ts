import z from 'zod'

export const commentTokenEntrySchema = z.object({
  token: z.string().trim(),
  expiresAt: z.number(),
})

export const commentTokenCookieSchema = z.record(z.string(), z.array(commentTokenEntrySchema))

export type CommentTokenCookieEntry = z.output<typeof commentTokenEntrySchema>
export type CommentTokenCookie = z.output<typeof commentTokenCookieSchema>

const COMMENT_TOKEN_COOKIE_NAME = '__comment_tokens'

export function parseCommentTokensCookie(cookieHeader: string | null): CommentTokenCookie {
  if (!cookieHeader) {
    return {}
  }
  const match = cookieHeader
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${COMMENT_TOKEN_COOKIE_NAME}=`))
  if (!match) {
    return {}
  }
  try {
    const raw = decodeURIComponent(match.slice(`${COMMENT_TOKEN_COOKIE_NAME}=`.length))
    const parsed: unknown = JSON.parse(raw)
    return commentTokenCookieSchema.parse(parsed)
  } catch {}
  return {}
}

function cookieAttributes(maxAge: number): string {
  const parts = ['Path=/', 'SameSite=Lax', 'HttpOnly']
  if (import.meta.env.PROD) {
    parts.push('Secure')
  }
  parts.push(`Max-Age=${maxAge}`)
  return parts.join('; ')
}

export function serializeCommentTokensCookie(payload: CommentTokenCookie): string {
  const value = encodeURIComponent(JSON.stringify(payload))
  const maxAge = 60 * 60 * 24 * 7
  return `${COMMENT_TOKEN_COOKIE_NAME}=${value}; ${cookieAttributes(maxAge)}`
}
