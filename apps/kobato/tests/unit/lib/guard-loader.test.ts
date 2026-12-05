import type { ContentBootstrapOutput } from '@kobato/api/contracts/public/content'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { describe, expect, it } from 'vitest'

import { guardLoader } from '@/lib/guard-loader'

function bootWith(role: ContentBootstrapOutput['currentUser']): ContentBootstrapOutput {
  return unsafeCast<ContentBootstrapOutput>({
    admin: role?.role === 'admin',
    currentUser: role,
    blogSettings: null,
    fonts: null,
    theme: null,
    csrfToken: 'guard-csrf',
    rum: null,
    installState: 'installed',
    i18n: { locale: 'en-US', revision: 'guard-test', messages: {} },
  })
}

async function catchThrown(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (error) {
    return error
  }
  throw new Error('expected the guard to throw')
}

describe('guardLoader', () => {
  it('redirects an anonymous viewer to signin with the request path as redirect_to', async () => {
    const stub = installStubKobato({ 'public.content.bootstrap': () => bootWith(null) })
    const guard = guardLoader('admin')

    const thrown = await catchThrown(guard({ request: new Request('http://localhost/admin/comments') }))

    expect(unsafeCast<Response>(thrown).status).toBe(302)
    expect(unsafeCast<Response>(thrown).headers.get('Location')).toBe(
      `/admin/signin?redirect_to=${encodeURIComponent('/admin/comments')}`,
    )
    expect(stub.callsFor('public.content.bootstrap')).toEqual([{ scope: 'workspace' }])
  })

  it('answers 403 for a signed-in viewer below the required role', async () => {
    installStubKobato({
      'public.content.bootstrap': () => bootWith({ id: 'u1', name: 'V', email: 'v@example.com', role: 'visitor' }),
    })
    const guard = guardLoader('admin')

    const thrown = await catchThrown(guard({ request: new Request('http://localhost/admin/comments') }))

    expect(unsafeCast<{ init?: { status?: number } }>(thrown).init?.status).toBe(403)
  })

  it('resolves null when the role is sufficient', async () => {
    installStubKobato({
      'public.content.bootstrap': () => bootWith({ id: 'u1', name: 'A', email: 'a@example.com', role: 'admin' }),
    })
    const guard = guardLoader('author')

    await expect(guard({ request: new Request('http://localhost/admin/posts') })).resolves.toBeNull()
  })
})
