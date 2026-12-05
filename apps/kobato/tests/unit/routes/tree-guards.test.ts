import type { ContentBootstrapOutput } from '@kobato/api/contracts/public/content'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { describe, expect, it } from 'vitest'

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

describe('route-tree guards', () => {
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
    const result = await clientLoader(
      unsafeCast<Parameters<typeof clientLoader>[0]>({ request: new Request('http://localhost/admin') }),
    )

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
    const result = await clientLoader(
      unsafeCast<Parameters<typeof clientLoader>[0]>({ request: new Request('http://localhost/admin') }),
    )

    expect(stub.callsFor('admin.comments.pendingCount')).toHaveLength(0)
    expect(result).toMatchObject({
      data: { pendingCommentCount: 0, pendingWebmentionCount: 0, userCount: 0 },
    })
  })

  it('admin layout redirects an anonymous viewer to signin', async () => {
    installStubKobato({ 'public.content.bootstrap': () => bootWith(null) })

    const { clientLoader } = await import('@/routes/admin/layout')
    const thrown = await catchThrown(
      clientLoader(
        unsafeCast<Parameters<typeof clientLoader>[0]>({ request: new Request('http://localhost/admin/posts') }),
      ),
    )

    expect(unsafeCast<Response>(thrown).status).toBe(302)
    expect(unsafeCast<Response>(thrown).headers.get('Location')).toBe(
      `/admin/signin?redirect_to=${encodeURIComponent('/admin/posts')}`,
    )
  })

  it('editor layout exposes the bootstrap user for an author', async () => {
    installStubKobato({ 'public.content.bootstrap': () => bootWith(user('author')) })

    const { clientLoader } = await import('@/routes/editor/layout')
    const result = await clientLoader(
      unsafeCast<Parameters<typeof clientLoader>[0]>({ request: new Request('http://localhost/editor/post/new') }),
    )

    expect(result).toMatchObject({ data: { currentUser: { id: 'u-author', role: 'author' } } })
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
    const result = await clientLoader(
      unsafeCast<Parameters<typeof clientLoader>[0]>({ request: new Request('http://localhost/admin/signin') }),
    )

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
