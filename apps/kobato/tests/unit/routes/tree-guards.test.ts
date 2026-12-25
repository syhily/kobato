import type { ContentBootstrapOutput } from '@kobato/api/contracts/public/content'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { RouterContextProvider } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'

import { queryClient } from '@/lib/query-client'
import { rootBootstrapQueryOptions } from '@/lib/root-bootstrap'

function bootWith(
  currentUser: ContentBootstrapOutput['currentUser'],
  overrides: Partial<ContentBootstrapOutput> = {},
): ContentBootstrapOutput {
  return testFixture<ContentBootstrapOutput>({
    admin: currentUser?.role === 'admin',
    currentUser,
    blogSettings: null,
    fonts: null,
    theme: null,
    csrfToken: 'layout-csrf',
    rum: null,
    installState: 'installed',
    i18n: { locale: 'en-US', revision: 'layout-guard-test', messages: {} },
    ...overrides,
  })
}

function user(role: 'admin' | 'author' | 'visitor'): NonNullable<ContentBootstrapOutput['currentUser']> {
  return { id: `u-${role}`, name: role, email: `${role}@example.com`, role }
}

async function catchThrown(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (error) {
    return error
  }
  throw new Error('expected the loader to throw')
}

function clientLoaderArgs(url: string) {
  return {
    request: new Request(url),
    url: new URL(url),
    pattern: new URL(url).pathname,
    params: {},
    context: new RouterContextProvider(),
    serverLoader: async () => undefined,
  }
}

describe('route-tree guards', () => {
  beforeEach(() => {
    queryClient.clear()
  })
  it('admin layout lets any signed-in viewer through and reads the shell data over orpc', async () => {
    installStubKobato({
      'public.content.bootstrap': () =>
        bootWith(
          user('admin'),
          testFixture<ContentBootstrapOutput>({
            blogSettings: {
              siteIdentity: { title: 'Layout Site' },
            },
          }),
        ),
      'admin.comments.pendingCount': () => ({ all: 2 }),
      'admin.webmentions.pendingCount': () => 3,
      'admin.users.count': () => 4,
    })

    const { clientLoader } = await import('@/routes/admin/layout')
    await clientLoader()

    expect(queryClient.getQueryData(rootBootstrapQueryOptions.queryKey)).toMatchObject({
      currentUser: { id: 'u-admin', role: 'admin' },
    })
    expect(queryClient.getQueryData(orpcQuery.admin.comments.pendingCount.queryOptions().queryKey)).toEqual({ all: 2 })
    expect(queryClient.getQueryData(orpcQuery.admin.webmentions.pendingCount.queryOptions().queryKey)).toBe(3)
    expect(queryClient.getQueryData(orpcQuery.admin.users.count.queryOptions().queryKey)).toBe(4)
  })

  it('admin layout skips the admin-only counters for an author', async () => {
    const stub = installStubKobato({
      'public.content.bootstrap': () => bootWith(user('author')),
      'admin.comments.pendingCount': () => ({ all: 2 }),
      'admin.webmentions.pendingCount': () => 3,
      'admin.users.count': () => 4,
    })

    const { clientLoader } = await import('@/routes/admin/layout')
    await clientLoader()

    expect(stub.callsFor('admin.comments.pendingCount')).toHaveLength(0)
    expect(queryClient.getQueryData(orpcQuery.admin.comments.pendingCount.queryOptions().queryKey)).toBeUndefined()
  })

  it('admin layout passes an anonymous bootstrap into query cache without prefetching admin counts', async () => {
    installStubKobato({ 'public.content.bootstrap': () => bootWith(null) })

    const { clientLoader } = await import('@/routes/admin/layout')
    await clientLoader()

    expect(queryClient.getQueryData(rootBootstrapQueryOptions.queryKey)).toMatchObject({ currentUser: null })
    expect(queryClient.getQueryData(orpcQuery.admin.comments.pendingCount.queryOptions().queryKey)).toBeUndefined()
  })

  it('editor layout declares the author minimum role handle for unified boundary guarding', async () => {
    const layout = await import('@/routes/editor/layout')
    expect(layout.handle).toMatchObject({ minRole: 'author' })
  })

  it('auth signin stays reachable for an anonymous viewer and passes install state through', async () => {
    const stub = installStubKobato({
      'public.content.bootstrap': () => bootWith(null),
      'account.auth.status': () => ({
        kind: 'view',
        redirectTo: '/',
        action: 'login',
        tokenError: null,
        resetToken: null,
        magicToken: null,
        authError: null,
        csrfToken: null,
      }),
    })

    const { clientLoader } = await import('@/routes/auth/signin')
    const result = await clientLoader(clientLoaderArgs('http://localhost/admin/signin'))

    expect(result).toMatchObject({
      data: { action: 'login', redirectTo: '/' },
    })
    expect(stub.callsFor('public.content.bootstrap')).toHaveLength(1)
  })

  it('auth setup redirects to signin once installed', async () => {
    installStubKobato({ 'public.content.bootstrap': () => bootWith(null) })

    const { clientLoader } = await import('@/routes/auth/setup/index')
    const thrown = await catchThrown(clientLoader())

    expect(testFixture<Response>(thrown).status).toBe(303)
    expect(testFixture<Response>(thrown).headers.get('Location')).toBe('/admin/signin')
  })
})
