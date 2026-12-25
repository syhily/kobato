import { apiContract } from '@kobato/api/contract'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { kobatoCsrfInterceptor } from '@kobato/server/http/orpc-base'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { ORPCError } from '@orpc/client'
import { afterEach, describe, expect, it } from 'vitest'

type CsrfInterceptorOptions = Parameters<typeof kobatoCsrfInterceptor>[0]

interface CsrfCallOptions {
  procedure: unknown
  url: string
  headers?: Record<string, string>
  csrfToken?: string
}

async function runCsrf(options: CsrfCallOptions): Promise<{ code: string | null; nextCalled: boolean }> {
  let nextCalled = false
  const interceptorOptions = testFixture<CsrfInterceptorOptions>({
    context: makePublicCtx({ csrfToken: options.csrfToken }),
    request: { url: options.url, headers: options.headers ?? {} },
    procedure: options.procedure,
    next: () => {
      nextCalled = true
      return Promise.resolve(testFixture<never>({}))
    },
  })
  try {
    await kobatoCsrfInterceptor(interceptorOptions)
    return { code: null, nextCalled }
  } catch (error) {
    return { code: error instanceof ORPCError ? String(error.code) : `unexpected:${String(error)}`, nextCalled }
  }
}

function seedCsrfSettings(csrf: { enabled: boolean; exemptPaths: string[] }): void {
  setBlogSettingsBundleForTests({
    ...TEST_BLOG_SETTINGS_BUNDLE,
    security: {
      ...TEST_BLOG_SETTINGS_BUNDLE.security!,
      csrf,
    },
  })
}

afterEach(() => {
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
})

describe('kobatoCsrfInterceptor', () => {
  it('rejects a non-exempt procedure when the header is missing', async () => {
    const outcome = await runCsrf({
      procedure: apiContract.public.likes.increase,
      url: '/rpc/public/likes/increase',
      csrfToken: 'valid-token',
    })
    expect(outcome.nextCalled).toBe(false)
    expect(outcome.code).toBe('FORBIDDEN')
  })

  it('rejects a mismatched token', async () => {
    const outcome = await runCsrf({
      procedure: apiContract.public.likes.increase,
      url: '/rpc/public/likes/increase',
      headers: { 'x-csrf-token': 'wrong-token' },
      csrfToken: 'valid-token',
    })
    expect(outcome.nextCalled).toBe(false)
    expect(outcome.code).toBe('FORBIDDEN')
  })

  it('passes a matching token through', async () => {
    const outcome = await runCsrf({
      procedure: apiContract.public.likes.increase,
      url: '/rpc/public/likes/increase',
      headers: { 'x-csrf-token': 'valid-token' },
      csrfToken: 'valid-token',
    })
    expect(outcome.nextCalled).toBe(true)
    expect(outcome.code).toBeNull()
  })

  it('exempts a declared publicRead procedure without a header', async () => {
    const outcome = await runCsrf({
      procedure: apiContract.public.content.bootstrap,
      url: '/rpc/public/content/bootstrap',
    })
    expect(outcome.nextCalled).toBe(true)
    expect(outcome.code).toBeNull()
  })

  it('exempts a declared csrfExempt procedure without a header', async () => {
    const outcome = await runCsrf({
      procedure: apiContract.public.webmentions.receive,
      url: '/rpc/public/webmentions/receive',
    })
    expect(outcome.nextCalled).toBe(true)
    expect(outcome.code).toBeNull()
  })

  it('exempts a settings-configured path exactly and by prefix', async () => {
    seedCsrfSettings({ enabled: true, exemptPaths: ['/rpc/webhook'] })
    const exact = await runCsrf({
      procedure: apiContract.public.likes.increase,
      url: '/rpc/webhook',
    })
    const prefixed = await runCsrf({
      procedure: apiContract.public.likes.increase,
      url: '/rpc/webhook/event',
    })
    expect(exact.nextCalled).toBe(true)
    expect(prefixed.nextCalled).toBe(true)
  })

  it('does not exempt a look-alike path that merely shares the prefix', async () => {
    seedCsrfSettings({ enabled: true, exemptPaths: ['/rpc/webhook'] })
    const outcome = await runCsrf({
      procedure: apiContract.public.likes.increase,
      url: '/rpc/webhookx',
      csrfToken: 'valid-token',
    })
    expect(outcome.nextCalled).toBe(false)
    expect(outcome.code).toBe('FORBIDDEN')
  })

  it('strips the query string before matching exempt paths', async () => {
    seedCsrfSettings({ enabled: true, exemptPaths: ['/rpc/webhook'] })
    const outcome = await runCsrf({
      procedure: apiContract.public.likes.increase,
      url: '/rpc/webhook?source=other',
      csrfToken: 'valid-token',
    })
    expect(outcome.nextCalled).toBe(true)
    expect(outcome.code).toBeNull()
  })

  it('skips validation entirely when security.csrf.enabled is false', async () => {
    seedCsrfSettings({ enabled: false, exemptPaths: [] })
    const outcome = await runCsrf({
      procedure: apiContract.public.likes.increase,
      url: '/rpc/public/likes/increase',
    })
    expect(outcome.nextCalled).toBe(true)
    expect(outcome.code).toBeNull()
  })
})
