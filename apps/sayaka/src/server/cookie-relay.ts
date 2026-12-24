import { defineMiddleware } from 'hono/handler'

import type { Env } from '@/server/hono-env'

export const cookieRelay = defineMiddleware<Env>(async (c, next) => {
  await next()
  const ctx = c.var.sayaka
  if (!ctx) {
    return
  }
  const cookies = ctx.responseHeaders.getSetCookie()
  if (cookies.length === 0) {
    return
  }
  const existing = new Set(c.res.headers.getSetCookie())
  for (const cookie of cookies) {
    if (!existing.has(cookie)) {
      c.res.headers.append('Set-Cookie', cookie)
      existing.add(cookie)
    }
  }
})
