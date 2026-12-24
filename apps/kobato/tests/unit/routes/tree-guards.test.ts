import type { ContentBootstrapOutput } from '@kobato/api/contracts/public/content'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { RouterContextProvider } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'

import { queryClient } from '@/lib/query-client'

function bootWith(
  currentUser: ContentBootstrapOutput['currentUser'],
  overrides: Partial<ContentBootstrapOutput> = {},
): ContentBootstrapOutput {
  return unsafeCast<ContentBootstrapOutput>({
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
    const stub = installStubKobato({
      'public.content.bootstrap': () =>
        bootWith(
          user('admin'),
          unsafeCast<ContentBootstrapOutput>({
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
    const result = await clientLoader()

    expect(result).toMatchObject({
      data: {
        currentUser: { id: 'u-admin', role: 'admin' },
        siteTitle: 'Layout Site',
        pendingCommentCount: 2,
        pendingWebmentionCount: 3,
        userCount: 4,
      },
    })
    expect(stub.callsFor('public.content.bootstrap')).toEqual([{ scope: 'workspace' }])
  })

  it('admin layout skips the admin-only counters for an author', async () => {
    const stub = installStubKobato({
      'public.content.bootstrap': () => bootWith(user('author')),
      'admin.comments.pendingCount': () => ({ all: 2 }),
      'admin.webmentions.pendingCount': () => 3,
      'admin.users.count': () => 4,
    })

    const { clientLoader } = await import('@/routes/admin/layout')
    const result = await clientLoader()

    expect(stub.callsFor('admin.comments.pendingCount')).toHaveLength(0)
    expect(result).toMatchObject({
      data: { pendingCommentCount: 0, pendingWebmentionCount: 0, userCount: 0 },
    })
  })

  it('admin layout passes an anonymous bootstrap through to RouteRoleBoundary for the signin redirect', async () => {
    installStubKobato({ 'public.content.bootstrap': () => bootWith(null) })

    const { clientLoader } = await import('@/routes/admin/layout')
    const result = await clientLoader()

    expect(result).toMatchObject({ data: { currentUser: { role: null } } })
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

    expect(unsafeCast<Response>(thrown).status).toBe(303)
    expect(unsafeCast<Response>(thrown).headers.get('Location')).toBe('/admin/signin')
  })
})
