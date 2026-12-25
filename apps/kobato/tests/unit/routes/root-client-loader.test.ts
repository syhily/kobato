import type { ContentBootstrapOutput } from '@kobato/api/contracts/public/content'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { queryClient } from '@/lib/query-client'
import { loadRootBootstrap } from '@/lib/root-bootstrap'
import { clientLoader } from '@/root'

function bootstrapStub(overrides: Partial<ContentBootstrapOutput> = {}): ContentBootstrapOutput {
  return testFixture<ContentBootstrapOutput>({
    admin: false,
    currentUser: null,
    blogSettings: null,
    fonts: null,
    theme: null,
    csrfToken: 'root-loader-csrf-token',
    rum: null,
    installState: 'installed',
    i18n: { locale: 'en-US', revision: 'root-loader-test', messages: {} },
    ...overrides,
  })
}

type RootClientLoaderArgs = Parameters<typeof clientLoader>[0]

function loaderArgs(path: string): RootClientLoaderArgs {
  return testFixture<RootClientLoaderArgs>({
    request: new Request(`http://localhost${path}`),
    params: {},
    context: undefined,
    serverLoader: () => Promise.resolve(),
  })
}

describe('root clientLoader', () => {
  beforeEach(() => {
    queryClient.clear()
  })

  it('returns the bootstrap shape minus the server-only fields', async () => {
    const stub = installStubKobato({ 'public.content.bootstrap': () => bootstrapStub() })

    const result = await clientLoader(loaderArgs('/admin'))

    expect(result).toStrictEqual({
      admin: false,
      currentUser: null,
      blogSettings: null,
      fonts: null,
      theme: null,
      csrfToken: 'root-loader-csrf-token',
      installState: 'installed',
      i18n: { locale: 'en-US', revision: 'root-loader-test', messages: {} },
    })
    await clientLoader(loaderArgs('/admin'))
    expect(stub.requests.map((request) => request.csrfToken)).toEqual([null, 'root-loader-csrf-token'])
  })

  it('redirects to /admin/setup with 303 while no admin exists', async () => {
    installStubKobato({ 'public.content.bootstrap': () => bootstrapStub({ installState: 'noAdmin' }) })

    await expect(clientLoader(loaderArgs('/admin/signin'))).rejects.toMatchObject({
      status: 303,
      headers: { get: testFixture<() => unknown>(expect.any(Function)) },
    })
    try {
      await clientLoader(loaderArgs('/admin/signin'))
    } catch (error) {
      expect(testFixture<Response>(error).status).toBe(303)
      expect(testFixture<Response>(error).headers.get('Location')).toBe('/admin/setup')
    }
  })

  it('stays on /admin/setup without redirecting while no admin exists', async () => {
    const stub = installStubKobato({ 'public.content.bootstrap': () => bootstrapStub({ installState: 'noAdmin' }) })

    const result = await clientLoader(loaderArgs('/admin/setup'))

    expect(result).toMatchObject({ installState: 'noAdmin', csrfToken: 'root-loader-csrf-token' })
    await clientLoader(loaderArgs('/admin/setup'))
    expect(stub.requests.map((request) => request.csrfToken)).toEqual([null, 'root-loader-csrf-token'])
  })

  it('issues ONE bootstrap for concurrent callers through the shared memo', async () => {
    const waiters: Array<(value: ContentBootstrapOutput) => void> = []
    const stub = installStubKobato({
      'public.content.bootstrap': () =>
        new Promise<ContentBootstrapOutput>((resolve) => {
          waiters.push(resolve)
        }),
    })

    const first = clientLoader(loaderArgs('/admin'))
    const second = loadRootBootstrap()
    await vi.waitFor(() => expect(stub.callsFor('public.content.bootstrap')).toHaveLength(1))
    for (const resolve of waiters) {
      resolve(bootstrapStub())
    }
    await Promise.all([first, second])
    expect(stub.callsFor('public.content.bootstrap')).toHaveLength(1)
  })

  it('re-freshens the root data on a later navigation through the same memoized call the children use', async () => {
    const boots = [bootstrapStub({ theme: 'light', csrfToken: 'first-navigation' })]
    const stub = installStubKobato({ 'public.content.bootstrap': () => boots.at(-1)! })

    const first = await clientLoader(loaderArgs('/admin'))
    expect(first.theme).toBe('light')
    expect(first.csrfToken).toBe('first-navigation')

    boots.push(bootstrapStub({ theme: 'dark', csrfToken: 'second-navigation' }))
    const navigation = clientLoader(loaderArgs('/admin/dashboard'))
    const child = loadRootBootstrap()

    const data = await navigation
    const childBoot = await child
    expect(data.theme).toBe('dark')
    expect(data.csrfToken).toBe('second-navigation')
    expect({ theme: childBoot.theme, csrfToken: childBoot.csrfToken }).toStrictEqual({
      theme: data.theme,
      csrfToken: data.csrfToken,
    })
    expect(stub.callsFor('public.content.bootstrap')).toHaveLength(2)
  })
})
