import type { Role } from '@kobato/api/floor/auth/roles'
import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { SessionUser } from '@kobato/server/domains/auth/session-storage'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { onErrorHandler } from '@kobato/server/http/errors'
import { requireRoleMw } from '@kobato/server/http/middlewares/hono-rbac'
import { makeRequestContext } from '@kobato/server/tests/utils/request-context'
import { makeSession } from '@kobato/server/tests/utils/session'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { describe, expect, it } from 'vitest'

function makeApp(options: { role: Role | null; locale?: AppLocale }): Hono {
  const user: SessionUser | null =
    options.role === null ? null : { id: '1', name: 'User', email: 'u@example.com', website: null, role: options.role }
  const session = makeSession(user === null ? {} : { user })
  const app = new Hono()
  app.use('*', async (c, next) => {
    c.set(
      unsafeCast<never>('requestContext'),
      unsafeCast<never>(
        makeRequestContext({
          session,
          user,
          localization: {
            locale: options.locale ?? 'zh-CN',
            timeZone: 'UTC',
            timeFormat: null,
            revision: 'boot-test:0000000000',
          },
        }),
      ),
    )
    await next()
  })
  app.onError((err, c) => onErrorHandler(err, unsafeCast<never>(c)))
  app.get('/protected', requireRoleMw('admin'), (c) => c.json({ ok: true }))
  return app
}

interface ErrorBody {
  error: { code: string; message: string; descriptor: { messageKey: string; fallbackMessage: string } }
}

describe('server/http/middlewares/hono-rbac — localized perimeter errors', () => {
  it('answers 401 with the request locale copy and the descriptor', async () => {
    const zh = await makeApp({ role: null }).request('/protected')
    expect(zh.status).toBe(401)
    const zhBody = unsafeCast<ErrorBody>(await zh.json())
    expect(zhBody.error).toMatchObject({
      code: 'UNAUTHORIZED',
      message: '需要登录后再操作。',
      descriptor: { messageKey: 'error.api.unauthorized', fallbackMessage: 'Sign in to continue.' },
    })

    const en = await makeApp({ role: null, locale: 'en-US' }).request('/protected')
    expect(en.status).toBe(401)
    expect(unsafeCast<ErrorBody>(await en.json()).error.message).toBe('Sign in to continue.')
  })

  it('answers 403 with the request locale copy and the descriptor', async () => {
    const zhTW = await makeApp({ role: 'author', locale: 'zh-TW' }).request('/protected')
    expect(zhTW.status).toBe(403)
    expect(unsafeCast<ErrorBody>(await zhTW.json()).error).toMatchObject({
      code: 'FORBIDDEN',
      message: '權限不足',
      descriptor: { messageKey: 'error.api.insufficientPermissions' },
    })

    const en = await makeApp({ role: 'author', locale: 'en-US' }).request('/protected')
    expect(unsafeCast<ErrorBody>(await en.json()).error.message).toBe('Insufficient permissions')
  })

  it('passes an authorized viewer through untouched', async () => {
    const res = await makeApp({ role: 'admin' }).request('/protected')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })

  it('keeps a plain raw HTTPException message unchanged (legacy fallback)', async () => {
    const app = new Hono()
    app.use('*', async (c, next) => {
      c.set(
        unsafeCast<never>('requestContext'),
        unsafeCast<never>(
          makeRequestContext({
            localization: { locale: 'en-US', timeZone: 'UTC', timeFormat: null, revision: 'boot-test:0000000000' },
          }),
        ),
      )
      c.set(unsafeCast<never>('requestId'), unsafeCast<never>('req-legacy'))
      await next()
    })
    app.onError((err, c) => onErrorHandler(err, unsafeCast<never>(c)))
    app.get('/legacy', () => {
      throw new HTTPException(418, { message: 'legacy raw copy' })
    })

    const res = await app.request('/legacy')
    expect(res.status).toBe(418)
    expect(unsafeCast<ErrorBody>(await res.json()).error).toMatchObject({
      code: 'BAD_REQUEST',
      message: 'legacy raw copy',
      descriptor: { messageKey: 'error.api.rawMessage', fallbackMessage: 'legacy raw copy' },
    })
  })
})
