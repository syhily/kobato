import type { BrowserEnv } from '@kobato/pack/instance/client/browser-env'
import type { APIRequestContext, BrowserContext } from '@playwright/test'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { signInAdmin } from '@kobato/pack/instance/browser/journey'
import { describe, expect, it } from 'vitest'

interface StubResponse {
  ok(): boolean
  status(): number
  json(): Promise<unknown>
}

interface StubPost {
  url: string
  data: unknown
  headers: Record<string, string>
}

const ENV: BrowserEnv = {
  baseUrl: 'https://kobato.test',
  adminEmail: 'admin@kobato.test',
  adminPassword: 'pw',
  postSlug: 'journey-post',
}

function stubContextOf(
  bootstrapEnvelope: unknown,
  loginEnvelope: unknown,
): {
  context: BrowserContext
  posts: StubPost[]
} {
  const posts: StubPost[] = []
  const request = {
    post: async (
      url: string,
      options: { data?: unknown; headers?: Record<string, string> } = {},
    ): Promise<StubResponse> => {
      posts.push({ url, data: options.data, headers: options.headers ?? {} })
      const body = url === '/rpc/public/content/bootstrap' ? bootstrapEnvelope : loginEnvelope
      return { ok: () => true, status: () => 200, json: async () => body }
    },
  }
  const context = testFixture<BrowserContext>({ request: testFixture<APIRequestContext>(request) })
  return { context, posts }
}

describe('instance/browser/journey — signInAdmin', () => {
  it('resolves off the enveloped redirect flow, posting the admin login behind the bootstrapped token', async () => {
    const { context, posts } = stubContextOf(
      { json: { csrfToken: 'a'.repeat(64) } },
      { json: { type: 'redirect', to: '/admin', message: null } },
    )

    await expect(signInAdmin(context, ENV)).resolves.toBeUndefined()

    expect(posts.map((post) => post.url)).toEqual(['/rpc/public/content/bootstrap', '/rpc/account/auth/login'])
    expect(posts[0].data).toEqual({ json: {} })
    expect(posts[1].data).toEqual({
      json: { email: ENV.adminEmail, password: ENV.adminPassword, redirectTo: '/admin' },
    })
    expect(posts[1].headers['x-csrf-token']).toBe('a'.repeat(64))
  })

  it('rejects a bare flow outside the oRPC envelope', async () => {
    const { context } = stubContextOf({ json: { csrfToken: 'a'.repeat(64) } }, { type: 'redirect', to: '/admin' })

    await expect(signInAdmin(context, ENV)).rejects.toThrow('admin sign-in returned 200 — check KOBATO_BROWSER_ADMIN_*')
  })
})
