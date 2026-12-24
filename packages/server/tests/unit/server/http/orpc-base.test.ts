import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { defineMutation } from '@kobato/api/rpc/define-procedure'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { parseCommentTokensCookie } from '@kobato/server/domains/engagement/comments/comment-token'
import {
  commentTokenCookie,
  implementForAccess,
  orpcInputValidationInterceptor,
  passkeyGuard,
  rateLimitByIp,
  resourceRateLimit,
} from '@kobato/server/http/orpc-base'
import { ActionFailure, DomainError, rawMessageDescriptor } from '@kobato/server/infra/http/errors'
import { __rateLimitKeysForTests, __resetRateLimitsForTests } from '@kobato/server/infra/rate-limit'
import { resetBlogSettingsForTests, setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { oc } from '@orpc/contract'
import { RateLimitHandlerPlugin } from '@orpc/ratelimit'
import { call, ORPCError, ValidationError } from '@orpc/server'
import { RPCHandler } from '@orpc/server/fetch'
import { beforeEach, describe, expect, it } from 'vitest'
import z from 'zod'

function seedSingleAttemptResourceBucket() {
  setBlogSettingsBundleForTests({
    ...TEST_BLOG_SETTINGS_BUNDLE,
    rateLimit: {
      ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!,
      resource: { windowSeconds: 60, maxAttempts: 1 },
    },
  })
}

const pingContract = {
  ping: oc.input(z.object({ msg: z.string().trim().min(1).max(20) })).output(z.object({ echoed: z.string().trim() })),
}
const pingImpl = implementForAccess(pingContract, 'public')
const router = pingImpl.router({
  ping: pingImpl.ping.use(resourceRateLimit).handler(({ input }) => ({ echoed: input.msg })),
})

const handler = new RPCHandler(router, {
  clientInterceptors: [orpcInputValidationInterceptor],
  plugins: [new RateLimitHandlerPlugin()],
})

async function callPing(input: unknown) {
  const result = await handler.handle(
    new Request('http://localhost/rpc/ping', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ json: input }),
    }),
    { prefix: '/rpc', context: makePublicCtx() },
  )
  if (!result.matched) {
    throw new Error('No route matched for /ping')
  }
  return result.response
}

describe('resourceRateLimit oRPC middleware', () => {
  beforeEach(() => {
    __resetRateLimitsForTests()
  })

  it('passes through under the budget, reading the client address from the context', async () => {
    const res = await callPing({ msg: 'hi' })

    expect(res.status).toBe(200)
    const body = unsafeCast<{ json: { echoed: string } }>(await res.json())
    expect(body.json.echoed).toBe('hi')
    expect(__rateLimitKeysForTests()).toEqual(['rate-limit:resource:127.0.0.1'])
    expect(res.headers.get('ratelimit-limit')).toBe(String(TEST_BLOG_SETTINGS_BUNDLE.rateLimit!.resource.maxAttempts))
    expect(res.headers.get('retry-after')).toBeNull()
  })

  it('answers 429 with the ORPCError shape when exceeded', async () => {
    seedSingleAttemptResourceBucket()
    const awaited1 = await callPing({ msg: 'hi' })
    expect(awaited1.status).toBe(200)

    const res = await callPing({ msg: 'hi' })

    expect(res.status).toBe(429)
    const text = await res.text()
    expect(text).toContain('TOO_MANY_REQUESTS')
    expect(text).toContain('请求过于频繁，请稍后再试。')
    expect(res.headers.get('ratelimit-limit')).toBe('1')
    expect(res.headers.get('ratelimit-remaining')).toBe('0')
    expect(res.headers.get('retry-after')).toMatch(/^\d+$/)
  })

  it('validates the input before the guard, matching the old inline order', async () => {
    seedSingleAttemptResourceBucket()

    const res = await callPing({ msg: '' })

    expect(res.status).not.toBe(429)
    expect(res.status).toBeGreaterThanOrEqual(400)
    expect(res.status).toBeLessThan(500)
    expect(__rateLimitKeysForTests()).toEqual([])
  })
})

describe('rateLimitByIp oRPC middleware', () => {
  beforeEach(() => {
    __resetRateLimitsForTests()
    resetBlogSettingsForTests()
  })

  it('normalizes IPv6 client addresses into a /64 bucket key', async () => {
    const limit = rateLimitByIp('custom-v6-test', { windowSeconds: 60, maxAttempts: 10 })
    const limitedRouter = pingImpl.router({ ping: pingImpl.ping.use(limit).handler(() => ({ echoed: 'ok' })) })
    const handler = new RPCHandler(limitedRouter, { plugins: [new RateLimitHandlerPlugin()] })

    for (const address of ['2001:db8::1', '2001:db8::2', '2001:db8::3']) {
      const result = await handler.handle(
        new Request('http://localhost/rpc/ping', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ json: { msg: 'hi' } }),
        }),
        { prefix: '/rpc', context: makePublicCtx({ clientAddress: address }) },
      )
      if (!result.matched) {
        throw new Error('No route matched for /ping')
      }
      expect(result.response.status).toBe(200)
    }

    expect(__rateLimitKeysForTests()).toEqual(['rate-limit:custom-v6-test:2001:db8:0:0::/64'])
  })
})

const passkeyContract = {
  passkeyPing: oc.input(z.object({})).output(z.object({ ok: z.boolean() })),
}
const passkeyImpl = implementForAccess(passkeyContract, 'public')
const passkeyRouter = passkeyImpl.router({
  passkeyPing: passkeyImpl.passkeyPing.use(passkeyGuard).handler(() => ({ ok: true })),
})

const passkeyHandler = new RPCHandler(passkeyRouter)

async function callPasskeyPing(input: unknown) {
  const result = await passkeyHandler.handle(
    new Request('http://localhost/rpc/passkeyPing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ json: input }),
    }),
    { prefix: '/rpc', context: makePublicCtx() },
  )
  if (!result.matched) {
    throw new Error('No route matched for /passkeyPing')
  }
  return result.response
}

function seedPasskeyBundle(enabled: boolean) {
  setBlogSettingsBundleForTests({
    ...TEST_BLOG_SETTINGS_BUNDLE,
    security: { ...TEST_BLOG_SETTINGS_BUNDLE.security!, passkey: { enabled } },
  })
}

describe('passkeyGuard oRPC middleware', () => {
  it('passes through when the passkey feature is enabled', async () => {
    seedPasskeyBundle(true)

    const res = await callPasskeyPing({})

    expect(res.status).toBe(200)
    const body = unsafeCast<{ json: { ok: boolean } }>(await res.json())
    expect(body.json.ok).toBe(true)
  })

  it('answers 400 with the canonical DomainError shape when disabled', async () => {
    seedPasskeyBundle(false)

    const res = await callPasskeyPing({})

    expect(res.status).toBe(400)
    const text = await res.text()
    expect(text).toContain('BAD_REQUEST')
    expect(text).toContain('Passkey 登录未启用。')
  })
})

const failingContract = {
  actionFailure: oc.input(z.object({})).output(z.object({ ok: z.boolean() })),
  domainError: oc.input(z.object({})).output(z.object({ ok: z.boolean() })),
  descriptorDomainError: oc.input(z.object({})).output(z.object({ ok: z.boolean() })),
  descriptorIssueDomainError: oc.input(z.object({})).output(z.object({ ok: z.boolean() })),
}
const failingImpl = implementForAccess(failingContract, 'public')
const failingRouter = failingImpl.router({
  actionFailure: failingImpl.actionFailure.handler(() => {
    throw new ActionFailure(429, rawMessageDescriptor('slow down'), [{ message: 'dup' }], { 'Retry-After': '30' })
  }),
  domainError: failingImpl.domainError.handler(() => {
    throw new DomainError('BAD_REQUEST', rawMessageDescriptor('bad patch'), [{ message: 'unknown key', path: ['seo'] }])
  }),
  descriptorDomainError: failingImpl.descriptorDomainError.handler(() => {
    throw new DomainError('NOT_FOUND', { messageKey: 'error.api.notFound', fallbackMessage: 'Resource not found.' })
  }),
  descriptorIssueDomainError: failingImpl.descriptorIssueDomainError.handler(() => {
    throw new DomainError(
      'BAD_REQUEST',
      { messageKey: 'admin.settings.errors.invalid', fallbackMessage: 'The settings data is invalid' },
      [
        {
          messageKey: 'admin.settings.rateLimit.error.windowMin',
          params: { min: 60 },
          fallbackMessage: 'The time window must be at least 60 seconds',
          path: ['signIn', 'windowSeconds'],
        },
      ],
    )
  }),
})

describe('domainErrorGuard translation', () => {
  it('summarizes oRPC input validation issues with their field paths', async () => {
    const res = await callPing({ msg: '' })

    expect(res.status).toBe(400)
    const body = unsafeCast<{
      json: { message: string; data: { issues: Array<{ path: string[]; message: string }> } }
    }>(await res.json())
    expect(body.json.message).toContain('msg')
    expect(body.json.message).not.toBe('Invalid Input')
    expect(body.json.data.issues[0]).toMatchObject({ path: ['msg'] })
  })

  it('forwards ActionFailure status, summarized message, and the descriptor data', async () => {
    const ctx = makePublicCtx()
    await expect(call(failingRouter.actionFailure, {}, { context: ctx })).rejects.toMatchObject({
      code: 'TOO_MANY_REQUESTS',
      message: 'slow down：dup',
      data: {
        descriptor: {
          messageKey: 'error.api.rawMessage',
          params: { message: 'slow down' },
          fallbackMessage: 'slow down',
        },
        issues: [
          {
            messageKey: 'error.api.rawMessage',
            params: { message: 'dup' },
            fallbackMessage: 'dup',
            message: 'dup',
          },
        ],
      },
    })
    expect(ctx.responseHeaders.get('Retry-After')).toBe('30')
  })

  it('keeps the DomainError code and carries descriptor + issue paths in data', async () => {
    const ctx = makePublicCtx()
    await expect(call(failingRouter.domainError, {}, { context: ctx })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      message: 'bad patch：seo：unknown key',
      data: {
        descriptor: { messageKey: 'error.api.rawMessage', fallbackMessage: 'bad patch' },
        issues: [
          { messageKey: 'error.api.rawMessage', fallbackMessage: 'unknown key', message: 'unknown key', path: ['seo'] },
        ],
      },
    })
  })

  it('translates a descriptor-based DomainError for the seeded locale', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      siteIdentity: { ...TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!, locale: 'en-US' },
    })
    try {
      const ctx = makePublicCtx()
      await expect(call(failingRouter.descriptorDomainError, {}, { context: ctx })).rejects.toMatchObject({
        code: 'NOT_FOUND',
        message: 'Resource not found.',
        data: { descriptor: { messageKey: 'error.api.notFound' } },
      })
    } finally {
      resetBlogSettingsForTests()
    }
  })

  it('carries each issue’s localized message next to its descriptor', async () => {
    const ctx = makePublicCtx()
    await expect(call(failingRouter.descriptorIssueDomainError, {}, { context: ctx })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      message: '设置数据无效：signIn.windowSeconds：时间窗口不能小于 60 秒',
      data: {
        descriptor: { messageKey: 'admin.settings.errors.invalid' },
        issues: [
          {
            messageKey: 'admin.settings.rateLimit.error.windowMin',
            params: { min: 60 },
            fallbackMessage: 'The time window must be at least 60 seconds',
            message: '时间窗口不能小于 60 秒',
            path: ['signIn', 'windowSeconds'],
          },
        ],
      },
    })
  })
})

describe('orpcInputValidationInterceptor', () => {
  it('rethrows an oRPC validation error whose data carries no issue array, unchanged', async () => {
    const original = new ORPCError('BAD_REQUEST', {
      message: 'validation failed elsewhere',
      cause: new ValidationError({ message: 'invalid', issues: [], invalidData: null }),
      data: { issues: 'not an array' },
    })

    await expect(
      orpcInputValidationInterceptor({ context: makePublicCtx(), next: () => Promise.reject(original) }),
    ).rejects.toBe(original)
  })

  it('carries a Zod default issue with its interpolation values through the real input-validation path', async () => {
    const res = await callPing({ msg: '' })
    const body = unsafeCast<{ json: { code: string; message: string; data: { issues: unknown[] } } }>(await res.json())

    expect(res.status).toBe(400)
    expect(body.json.code).toBe('BAD_REQUEST')
    expect(body.json.message).toBe('输入数据无效：msg：字符串长度至少 1 个字符')
    expect(body.json.data.issues[0]).toEqual({
      messageKey: 'validation.zod.tooSmall',
      params: { origin: 'string', bound: 'inclusive', minimum: 1, minimumDigits: '1', min: 1 },
      fallbackMessage: 'A string must have at least 1 character',
      message: '字符串长度至少 1 个字符',
      code: 'too_small',
      path: ['msg'],
    })
  })
})

const gateContract = {
  whoami: oc.input(z.object({})).output(z.object({ id: z.string().trim() })),
}
const gateImpl = implementForAccess(gateContract, 'authenticated')
const gateRouter = gateImpl.router({
  whoami: gateImpl.whoami.handler(({ context }) => ({ id: context.viewer.id })),
})

describe('localized middleware gates', () => {
  it('answers 401 with the localized message and its descriptor', async () => {
    const ctx = makePublicCtx()
    await expect(call(gateRouter.whoami, {}, { context: ctx })).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
      message: '需要登录后再操作。',
      data: { descriptor: { messageKey: 'error.api.unauthorized' } },
    })
  })
})

const REFRESH_VALUE = { 'pk-1': [{ token: 'tok-1', expiresAt: 123 }] }

const tokenContract = {
  read: oc.input(z.object({})).output(z.object({ pages: z.array(z.string().trim()) })),
  refresh: oc.input(z.object({})).output(z.object({ ok: z.boolean() })),
  refreshThenThrow: oc.input(z.object({})).output(z.object({ ok: z.boolean() })),
}
const tokenImpl = implementForAccess(tokenContract, 'public')
const tokenRouter = tokenImpl.router({
  read: tokenImpl.read.use(commentTokenCookie).handler(({ context }) => ({
    pages: Object.keys(context.commentTokens.cookie),
  })),
  refresh: tokenImpl.refresh.use(commentTokenCookie).handler(({ context }) => {
    context.commentTokens.refreshed = REFRESH_VALUE
    return { ok: true }
  }),
  refreshThenThrow: tokenImpl.refreshThenThrow.use(commentTokenCookie).handler(({ context }) => {
    context.commentTokens.refreshed = REFRESH_VALUE
    throw new DomainError('NOT_FOUND')
  }),
})

function makeCookieCtx(): ReturnType<typeof makePublicCtx> {
  const ctx = makePublicCtx()
  const payload = { 'pk-1': [{ token: 'tok-1', expiresAt: 999 }] }
  ctx.requestFacts = { ...ctx.requestFacts, cookie: `__comment_tokens=${encodeURIComponent(JSON.stringify(payload))}` }
  return ctx
}

describe('commentTokenCookie oRPC middleware', () => {
  it('parses the request cookie into context.commentTokens.cookie', async () => {
    const ctx = makeCookieCtx()
    const res = await call(tokenRouter.read, {}, { context: ctx })
    expect(res).toEqual({ pages: ['pk-1'] })
    expect(ctx.responseHeaders.get('Set-Cookie')).toBeNull()
  })

  it('writes the refreshed cookie back as Set-Cookie after the handler', async () => {
    const ctx = makePublicCtx()
    const res = await call(tokenRouter.refresh, {}, { context: ctx })
    expect(res).toEqual({ ok: true })
    const setCookie = ctx.responseHeaders.get('Set-Cookie')
    expect(setCookie).toContain('__comment_tokens=')
    expect(parseCommentTokensCookie(setCookie)).toEqual(REFRESH_VALUE)
  })

  it('still writes the cookie when the handler throws after assigning refreshed', async () => {
    const ctx = makePublicCtx()
    await expect(call(tokenRouter.refreshThenThrow, {}, { context: ctx })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    expect(ctx.responseHeaders.get('Set-Cookie')).toContain('__comment_tokens=')
  })
})

const implementerContract = {
  ping: defineMutation()
    .input(z.object({ msg: z.string().trim() }))
    .output(z.object({ ok: z.boolean() })),
  boom: defineMutation()
    .input(z.object({}))
    .output(z.object({ ok: z.boolean() })),
}

const publicImpl = implementForAccess(implementerContract, 'public')
const publicImplRouter = publicImpl.router({
  ping: publicImpl.ping.handler(({ context }) => ({ ok: context.viewer === null })),
  boom: publicImpl.boom.handler(() => {
    throw new DomainError('BAD_REQUEST', rawMessageDescriptor('impl boom'))
  }),
})

const authedContract = {
  me: defineMutation()
    .input(z.object({}))
    .output(z.object({ id: z.string().trim() })),
}
const authedImpl = implementForAccess(authedContract, 'authenticated')
const authedImplRouter = authedImpl.router({
  me: authedImpl.me.handler(({ context }) => ({ id: context.viewer.id })),
})

describe('contract implementer bases', () => {
  it('flows the HandlerContext and validates the contract input before the handler', async () => {
    const ctx = makePublicCtx()
    await expect(call(publicImplRouter.ping, { msg: 'hi' }, { context: ctx })).resolves.toEqual({ ok: true })
    await expect(
      call(publicImplRouter.ping, unsafeCast<{ msg: string }>({ wrong: 1 }), { context: ctx }),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    })
  })

  it('translates DomainError through the shared domain guard', async () => {
    const ctx = makePublicCtx()
    await expect(call(publicImplRouter.boom, {}, { context: ctx })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      message: 'impl boom',
      data: {
        descriptor: { messageKey: 'error.api.rawMessage', params: { message: 'impl boom' } },
      },
    })
  })

  it('mounts the base middleware exactly once per procedure', () => {
    for (const procedure of [publicImplRouter.ping, publicImplRouter.boom]) {
      expect(procedure['~orpc'].orderedMiddlewares).toHaveLength(1)
    }
  })

  it('keeps the auth gate outermost on the authed base', async () => {
    await expect(call(authedImplRouter.me, {}, { context: makePublicCtx() })).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
      message: '需要登录后再操作。',
    })
  })
})
